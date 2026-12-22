package org.darkz.feasibility;

public final class ArtSmoke {
    public static void main(String[] args) {
        long checksum = 0;
        for (int i = 1; i <= 10000; i++) {
            checksum += (long) i * 3L;
        }
        System.out.println("DARKZ ART DEX SMOKE TEST");
        System.out.println("vm_name=" + System.getProperty("java.vm.name"));
        System.out.println("vm_version=" + System.getProperty("java.vm.version"));
        System.out.println("java_version=" + System.getProperty("java.version"));
        System.out.println("available_processors=" + Runtime.getRuntime().availableProcessors());
        System.out.println("checksum=" + checksum);
    }
}