-- DARKZBLOX catalog and creator-project migration.
-- Apply once to D1 database darkz-hrz-store-auth.
-- This migration was applied to production on 2026-12-27.

ALTER TABLE users ADD COLUMN avatar_preset TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS creator_projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  prompt TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Em desenvolvimento'
    CHECK(status IN ('Em desenvolvimento','Em breve','Futuro lançamento','Conceito futuro')),
  listed INTEGER NOT NULL DEFAULT 0 CHECK(listed IN (0,1)),
  manifest_json TEXT NOT NULL DEFAULT '{}',
  package_key TEXT NOT NULL DEFAULT '',
  version TEXT NOT NULL DEFAULT '0.1.0',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS experiences (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  creator_handle TEXT NOT NULL,
  category TEXT NOT NULL,
  filters_json TEXT NOT NULL DEFAULT '[]',
  description TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('Em desenvolvimento','Em breve','Futuro lançamento','Conceito futuro')),
  tags_json TEXT NOT NULL DEFAULT '[]',
  inspiration_note TEXT NOT NULL DEFAULT '',
  is_listed INTEGER NOT NULL DEFAULT 1 CHECK(is_listed IN (0,1)),
  is_playable INTEGER NOT NULL DEFAULT 0 CHECK(is_playable IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 100,
  project_id TEXT UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(project_id) REFERENCES creator_projects(id) ON DELETE CASCADE,
  FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS experience_favorites (
  user_id TEXT NOT NULL,
  experience_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(user_id,experience_id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(experience_id) REFERENCES experiences(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_experiences_listed_order ON experiences(is_listed,sort_order,created_at);
CREATE INDEX IF NOT EXISTS idx_projects_owner_updated ON creator_projects(user_id,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_favorites_user_created ON experience_favorites(user_id,created_at DESC);

INSERT OR IGNORE INTO schema_migrations(version,applied_at)
VALUES('0001_catalog_projects',CAST(strftime('%s','now') AS INTEGER));

-- Initial concepts (all not playable, no invented activity metrics).
INSERT OR IGNORE INTO experiences
(id,slug,title,creator_handle,category,filters_json,description,status,tags_json,inspiration_note,is_listed,is_playable,sort_order,created_at,updated_at)
VALUES
('catalog-darkdoors','darkdoors','DARKDOORS','@DarkzStudio','Terror / Sobrevivência','["Terror"]','Abra portas numeradas em um hotel escuro, sobreviva a entidades e esconda-se antes que as luzes pisquem.','Em desenvolvimento','["Terror","Sobrevivência","Exploração"]','Conceito original DARKZ inspirado em um gênero de jogos; não utiliza marcas, logos ou assets de terceiros.',1,0,10,CAST(strftime('%s','now') AS INTEGER),CAST(strftime('%s','now') AS INTEGER)),
('catalog-zsaken','zsaken','ZSAKEN','@ShadowCore','Sobrevivência / Assimetria','["Terror"]','Sobreviva a caçadores implacáveis em mapas sombrios usando habilidades, furtividade e trabalho em equipe.','Em desenvolvimento','["Sobrevivência","Assimetria","Equipe"]','Conceito original DARKZ inspirado em um gênero de jogos; não utiliza marcas, logos ou assets de terceiros.',1,0,20,CAST(strftime('%s','now') AS INTEGER),CAST(strftime('%s','now') AS INTEGER)),
('catalog-darkblox-fruits','darkblox-fruits','DARKBLOX FRUITS','@OceanForge','Aventura / RPG','["Aventura"]','Navegue por ilhas, enfrente chefes e domine poderes misteriosos para subir de nível.','Em breve','["Aventura","RPG","Ilhas"]','Conceito original DARKZ inspirado em um gênero de jogos; não utiliza marcas, logos ou assets de terceiros.',1,0,30,CAST(strftime('%s','now') AS INTEGER),CAST(strftime('%s','now') AS INTEGER)),
('catalog-darkbrookhaven','darkbrookhaven','DARKBROOKHAVEN','@CityCraftAI','Roleplay / Vida','["Roleplay"]','Explore a cidade, escolha casas e veículos e crie histórias com outros jogadores.','Futuro lançamento','["Roleplay","Cidade","Vida"]','Conceito original DARKZ inspirado em um gênero de jogos; não utiliza marcas, logos ou assets de terceiros.',1,0,40,CAST(strftime('%s','now') AS INTEGER),CAST(strftime('%s','now') AS INTEGER)),
('catalog-shadow-murder','shadow-murder','SHADOW MURDER','@NightBlade','Mistério / Ação','["Mistério"]','Descubra quem é o assassino antes que seja tarde ou proteja os inocentes em rodadas rápidas.','Em breve','["Mistério","Ação","Rodadas"]','Conceito original DARKZ inspirado em um gênero de jogos; não utiliza marcas, logos ou assets de terceiros.',1,0,50,CAST(strftime('%s','now') AS INTEGER),CAST(strftime('%s','now') AS INTEGER)),
('catalog-dark-tower','dark-tower','DARK TOWER','@ObbyLab','Obby / Parkour','["Obby"]','Escale torres cheias de obstáculos e armadilhas sem checkpoints antes que o tempo acabe.','Futuro lançamento','["Obby","Parkour","Desafio"]','Conceito original DARKZ inspirado em um gênero de jogos; não utiliza marcas, logos ou assets de terceiros.',1,0,60,CAST(strftime('%s','now') AS INTEGER),CAST(strftime('%s','now') AS INTEGER));
