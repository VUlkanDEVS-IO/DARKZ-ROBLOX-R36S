export const PACKAGE_MAX_BYTES = 25 * 1024 * 1024;
export const PACKAGE_MANIFEST_MAX_BYTES = 1_800_000;
const STORED_KEY_PREFIX = "kv:v1:";
const ZIP_EOCD = 0x06054b50;
const ZIP_CENTRAL = 0x02014b50;
const ZIP_LOCAL = 0x04034b50;
const textDecoder = new TextDecoder("utf-8", { fatal: true });

function asBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  throw new TypeError("O pacote precisa ser um ArrayBuffer ou Uint8Array.");
}

const CRC32_TABLE = new Uint32Array(256);
for (let index = 0; index < CRC32_TABLE.length; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  CRC32_TABLE[index] = value >>> 0;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    const byte = bytes[index];
    crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ byte) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function safeArchivePath(name) {
  if (!name || name.length > 512 || /[\u0000-\u001f\u007f]/.test(name)) return false;
  const normalized = name.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) return false;
  return !normalized.split("/").some(part => part === "..");
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream !== "function") {
    throw new Error("Este ambiente não oferece descompressão ZIP segura.");
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > PACKAGE_MANIFEST_MAX_BYTES) {
        await reader.cancel();
        throw new Error("O project.json excede 1,8 MB.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

function findEndOfCentralDirectory(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const min = Math.max(0, bytes.byteLength - 65_557);
  for (let offset = bytes.byteLength - 22; offset >= min; offset -= 1) {
    if (view.getUint32(offset, true) === ZIP_EOCD) return offset;
  }
  throw new Error("Arquivo inválido: assinatura ZIP final não encontrada.");
}

export async function inspectDZXP(input, expectedProjectId) {
  const bytes = asBytes(input);
  if (bytes.byteLength > PACKAGE_MAX_BYTES) throw new Error("O pacote excede o limite gratuito de 25 MiB do Workers KV.");
  if (bytes.byteLength < 22) throw new Error("Arquivo inválido: ZIP incompleto.");

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== ZIP_LOCAL) throw new Error("Arquivo inválido: assinatura ZIP ausente.");
  const eocd = findEndOfCentralDirectory(bytes);
  const disk = view.getUint16(eocd + 4, true);
  const centralDisk = view.getUint16(eocd + 6, true);
  const diskEntries = view.getUint16(eocd + 8, true);
  const entryCount = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  const commentLength = view.getUint16(eocd + 20, true);
  if (disk !== 0 || centralDisk !== 0 || diskEntries !== entryCount) throw new Error("ZIP dividido em vários discos não é suportado.");
  if (entryCount === 0 || entryCount > 512) throw new Error("O pacote precisa ter de 1 a 512 arquivos.");
  if (centralOffset + centralSize !== eocd || eocd + 22 + commentLength !== bytes.byteLength) {
    throw new Error("Estrutura ZIP inválida ou inconsistente.");
  }

  let cursor = centralOffset;
  const names = new Set();
  let projectEntry = null;
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > eocd || view.getUint32(cursor, true) !== ZIP_CENTRAL) {
      throw new Error("Diretório central ZIP inválido.");
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const entryCommentLength = view.getUint16(cursor + 32, true);
    const diskStart = view.getUint16(cursor + 34, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const end = cursor + 46 + nameLength + extraLength + entryCommentLength;
    if (end > eocd || diskStart !== 0 || compressedSize === 0xffffffff ||
        uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error("Entrada ZIP ZIP64 ou fora dos limites não suportada.");
    }
    if (flags & 1) throw new Error("Pacotes ZIP criptografados não são aceitos.");
    if (method !== 0 && method !== 8) throw new Error("Método de compactação ZIP não suportado.");
    let name;
    try { name = textDecoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength)); }
    catch { throw new Error("O ZIP contém um nome de arquivo inválido."); }
    if (!safeArchivePath(name)) throw new Error("O pacote contém um caminho de arquivo inseguro.");
    if (names.has(name)) throw new Error("O pacote contém nomes de arquivos duplicados.");
    names.add(name);

    if (name === "project.json") {
      if (projectEntry) throw new Error("O pacote contém mais de um project.json.");
      if (uncompressedSize > PACKAGE_MANIFEST_MAX_BYTES || compressedSize > PACKAGE_MANIFEST_MAX_BYTES) {
        throw new Error("O project.json excede 1,8 MB.");
      }
      projectEntry = { name, method, compressedSize, uncompressedSize, localOffset, crc: view.getUint32(cursor + 16, true) };
    }
    cursor = end;
  }
  if (cursor !== eocd || !projectEntry) throw new Error("O pacote precisa conter project.json na raiz.");

  const local = projectEntry.localOffset;
  if (local + 30 > centralOffset || view.getUint32(local, true) !== ZIP_LOCAL) {
    throw new Error("Cabeçalho local do project.json inválido.");
  }
  const localFlags = view.getUint16(local + 6, true);
  const localMethod = view.getUint16(local + 8, true);
  const localNameLength = view.getUint16(local + 26, true);
  const localExtraLength = view.getUint16(local + 28, true);
  if ((localFlags & 1) || localMethod !== projectEntry.method) throw new Error("Cabeçalho local do project.json inconsistente.");
  const localNameEnd = local + 30 + localNameLength;
  const dataStart = localNameEnd + localExtraLength;
  const localName = textDecoder.decode(bytes.subarray(local + 30, localNameEnd));
  const dataEnd = dataStart + projectEntry.compressedSize;
  if (localName !== "project.json" || dataEnd > centralOffset) throw new Error("Dados do project.json fora dos limites do ZIP.");

  const compressed = bytes.subarray(dataStart, dataEnd);
  const manifestBytes = projectEntry.method === 0 ? compressed : await inflateRaw(compressed);
  if (manifestBytes.byteLength !== projectEntry.uncompressedSize ||
      manifestBytes.byteLength > PACKAGE_MANIFEST_MAX_BYTES ||
      crc32(manifestBytes) !== projectEntry.crc) {
    throw new Error("Integridade do project.json inválida.");
  }
  let manifest;
  try { manifest = JSON.parse(textDecoder.decode(manifestBytes)); }
  catch { throw new Error("project.json não contém JSON UTF-8 válido."); }
  if (!manifest || manifest.format !== "DARKZBLOX-DZXP" || manifest.formatVersion !== 2 ||
      manifest.packageType !== "luau-3d-project") {
    throw new Error("Formato incompatível: esperado DARKZBLOX-DZXP v2.");
  }
  if (!expectedProjectId || manifest.project?.id !== expectedProjectId) {
    throw new Error("O project.json não corresponde ao ID do projeto salvo.");
  }
  if (!Array.isArray(manifest.scripts) || !manifest.scene || typeof manifest.scene !== "object") {
    throw new Error("O manifesto precisa incluir scene e scripts válidos.");
  }
  const serverScripts = manifest.scripts.filter(script =>
    script && (script.kind === "server" || String(script.path || "").startsWith("ServerScriptService/")) &&
    typeof script.code === "string" && script.code.length > 0
  );
  if (serverScripts.length > 32 || serverScripts.some(script => script.code.length > 65_536) ||
      serverScripts.reduce((sum, script) => sum + script.code.length, 0) > 262_144) {
    throw new Error("Scripts de servidor excedem os limites atuais do runtime Luau.");
  }
  return { manifest, entryCount, size: bytes.byteLength };
}

export function makeStoredPackageKey(userId, projectId, version, releaseId) {
  const segment = (value, label, pattern) => {
    const text = String(value || "");
    if (!pattern.test(text)) throw new TypeError(label + " inválido.");
    return text;
  };
  const user = segment(userId, "userId", /^[A-Za-z0-9_-]{1,64}$/);
  const project = segment(projectId, "projectId", /^[a-f0-9-]{36}$/i);
  const versionPart = segment(version, "version", /^[A-Za-z0-9._-]{1,32}$/);
  const release = segment(releaseId, "releaseId", /^[A-Za-z0-9_-]{8,64}$/);
  return "packages/" + user + "/" + project + "/" + versionPart + "/" + release + ".dzxp";
}

export function wrapStoredPackageKey(key) {
  const value = String(key || "");
  if (!value.startsWith("packages/") || value.includes("..") || value.includes("\\")) {
    throw new TypeError("Chave KV de pacote inválida.");
  }
  return STORED_KEY_PREFIX + value;
}

export function unwrapStoredPackageKey(value) {
  const stored = String(value || "");
  if (!stored.startsWith(STORED_KEY_PREFIX)) return null;
  const key = stored.slice(STORED_KEY_PREFIX.length);
  if (!key.startsWith("packages/") || key.includes("..") || key.includes("\\")) return null;
  return key;
}

export async function putStoredPackage(kv, key, bytes, metadata = {}) {
  if (!kv || typeof kv.put !== "function") throw new Error("Binding KV GAMES_KV indisponível.");
  const source = asBytes(bytes);
  const copy = new Uint8Array(source.byteLength);
  copy.set(source);
  await kv.put(key, copy.buffer, { metadata });
}

export async function getStoredPackage(kv, key) {
  if (!kv || typeof kv.get !== "function") throw new Error("Binding KV GAMES_KV indisponível.");
  return kv.get(key, "arrayBuffer");
}

export async function deleteStoredPackage(kv, key) {
  if (!kv || typeof kv.delete !== "function") throw new Error("Binding KV GAMES_KV indisponível.");
  await kv.delete(key);
}

export function toStoredPackageKey(key) {
  return wrapStoredPackageKey(key);
}
