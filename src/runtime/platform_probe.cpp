#include <fstream>
#include <iostream>
#include <string>
#if defined(__linux__)
#include <sys/utsname.h>
#endif
static std::string read_file(const char* p) {
  std::ifstream f(p); if (!f) return {};
  return std::string(std::istreambuf_iterator<char>(f), {});
}
static std::string field(const std::string& s, const std::string& k) {
  auto p=s.find(k); if(p==std::string::npos) return "unknown";
  auto e=s.find('\n',p); auto v=s.substr(p,e==std::string::npos?e:e-p);
  auto c=v.find(':'); if(c!=std::string::npos) v=v.substr(c+1);
  while(!v.empty() && (v[0]==' '||v[0]=='\t')) v.erase(v.begin());
  return v;
}
int main() {
  std::cout << "DARKZ Android Runtime - Platform Probe\n";
#if defined(__linux__)
  utsname u{}; if(uname(&u)==0) {
    std::cout<<"OS: "<<u.sysname<<"\nKernel: "<<u.release<<"\nMachine: "<<u.machine<<"\n";
  }
  auto cpu=read_file("/proc/cpuinfo"), mem=read_file("/proc/meminfo");
  std::cout<<"CPU: "<<field(cpu,"model name")<<"\n";
  if(field(cpu,"model name")=="unknown") std::cout<<"CPU hardware: "<<field(cpu,"Hardware")<<"\n";
  std::cout<<"Memory: "<<field(mem,"MemTotal")<<"\nAvailable: "<<field(mem,"MemAvailable")<<"\n";
#if defined(__aarch64__)
  std::cout<<"Native ARM64: yes\n";
#else
  std::cout<<"Native ARM64: no\n";
#endif
  std::cout<<"ART: not tested\nBionic isolation: not implemented\nGLES: next probe\n";
  std::cout<<"No x86-only Syscall User Dispatch dependency.\n";
#else
  std::cout<<"Host: non-Linux development system\n";
  std::cout<<"Run on R36S for actual kernel, memory and hardware facts.\n";
#endif
  std::cout<<"Diagnostic only; no Android app was launched.\n";
  return 0;
}
