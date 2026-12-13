/// <reference types="vite/client" />

import fallbackRelease from './release.fallback.json';

export type PlatformId = 'windows' | 'macos' | 'linux' | 'android' | 'ios';

export interface DownloadPackage {
  id: string;
  name: string;
  filename: string;
  format: string;
  downloadUrl: string;
  size: string;
  arch: string;
  // Set only when a package lags behind CURRENT_VERSION.
  version?: string;
  badge?: {
    en: string;
    id: string;
  };
  desc: {
    en: string;
    id: string;
  };
  sha256?: string;
}

export interface PlatformConfig {
  id: PlatformId;
  name: string;
  primaryPackageId: string;
  ctaSubtext: {
    en: string;
    id: string;
  };
  packages: DownloadPackage[];
}

interface ReleaseAsset {
  filename: string;
  downloadUrl: string;
  sizeBytes: number;
  size: string;
  sha256?: string;
}

interface ReleaseData {
  source: 'github' | 'fallback';
  version: string;
  releaseUrl: string;
  checksumsUrl: string;
  assets: Record<string, ReleaseAsset>;
  ios: {
    version: string;
    releaseUrl: string;
    assets: Record<string, ReleaseAsset>;
  };
}

// Filled by scripts/fetch-release-data.mjs before dev/build. Falls back to the
// committed snapshot when the fetch fails locally; CI fails the build instead.
const generatedReleases = import.meta.glob<ReleaseData>('./release.generated.json', {
  eager: true,
  import: 'default',
});
const release: ReleaseData =
  generatedReleases['./release.generated.json'] ?? (fallbackRelease as ReleaseData);

export const CURRENT_VERSION = release.version;
export const RELEASE_BASE_URL = 'https://github.com/rafliadipratama/sorafy/releases/latest';
export const CHECKSUMS_URL = release.checksumsUrl;

const v = CURRENT_VERSION;
// The iOS build stopped being published after v2.0.0, so it links to that release directly.
const IOS_VERSION = release.ios.version;

function releaseAsset(
  id: string,
  assets: Record<string, ReleaseAsset> = release.assets,
): Pick<DownloadPackage, 'filename' | 'downloadUrl' | 'size' | 'sha256'> {
  const asset = assets[id];
  if (!asset) {
    throw new Error(`[release-data] missing asset "${id}"`);
  }
  return {
    filename: asset.filename,
    downloadUrl: asset.downloadUrl,
    size: asset.size,
    sha256: asset.sha256,
  };
}

export const PLATFORMS: Record<PlatformId, PlatformConfig> = {
  windows: {
    id: 'windows',
    name: 'Windows',
    primaryPackageId: 'win-setup',
    ctaSubtext: {
      en: `v${v} • Windows 10 / 11 (64-bit) • Direct Download`,
      id: `v${v} • Windows 10 / 11 (64-bit) • Unduh Langsung`
    },
    packages: [
      {
        id: 'win-setup',
        name: 'SoraFy for Windows (.exe)',
        ...releaseAsset('win-setup'),
        format: '.exe',
        arch: 'Windows 10 / 11 (64-bit)',
        badge: {
          en: 'Recommended',
          id: 'Disarankan'
        },
        desc: {
          en: 'Standard Windows installer with a desktop shortcut and Start Menu entry.',
          id: 'Installer resmi Windows lengkap dengan shortcut desktop dan entri Start Menu.'
        }
      }
    ]
  },
  linux: {
    id: 'linux',
    name: 'Linux',
    primaryPackageId: 'linux-appimage',
    ctaSubtext: {
      en: `v${v} • Universal Linux (x86_64) • Direct Download`,
      id: `v${v} • Universal Linux (x86_64) • Unduh Langsung`
    },
    packages: [
      {
        id: 'linux-appimage',
        name: 'Universal AppImage Package',
        ...releaseAsset('linux-appimage'),
        format: '.AppImage',
        arch: 'x86_64',
        badge: {
          en: 'Universal',
          id: 'Universal'
        },
        desc: {
          en: 'Self-contained executable for Ubuntu, Fedora, Arch, Debian, openSUSE, and any standard Linux distro.',
          id: 'Aplikasi portabel mandiri untuk Ubuntu, Fedora, Arch, Debian, openSUSE, dan semua distro Linux modern.'
        }
      },
      {
        id: 'linux-deb',
        name: 'Debian / Ubuntu Package (.deb)',
        ...releaseAsset('linux-deb'),
        format: '.deb',
        arch: 'APT / dpkg (amd64)',
        badge: {
          en: 'Debian / Ubuntu',
          id: 'Debian / Ubuntu'
        },
        desc: {
          en: 'Native package for Debian, Ubuntu, Linux Mint, and Pop!_OS with system package manager integration.',
          id: 'Paket installer native untuk Debian, Ubuntu, Linux Mint, dan Pop!_OS dengan manajemen sistem apt.'
        }
      },
      {
        id: 'linux-rpm',
        name: 'Fedora / openSUSE Package (.rpm)',
        ...releaseAsset('linux-rpm'),
        format: '.rpm',
        arch: 'DNF / Zypper (x86_64)',
        badge: {
          en: 'Fedora / openSUSE',
          id: 'Fedora / openSUSE'
        },
        desc: {
          en: 'Native package for Fedora, RHEL-based distros, and openSUSE, installed through the system package manager.',
          id: 'Paket installer native untuk Fedora, distro berbasis RHEL, dan openSUSE melalui package manager sistem.'
        }
      }
    ]
  },
  macos: {
    id: 'macos',
    name: 'macOS',
    primaryPackageId: 'mac-arm',
    ctaSubtext: {
      en: `v${v} • Apple Silicon (M1 and later) • Direct Download`,
      id: `v${v} • Apple Silicon (M1 ke atas) • Unduh Langsung`
    },
    packages: [
      {
        id: 'mac-arm',
        name: 'macOS (Apple Silicon)',
        ...releaseAsset('mac-arm'),
        format: '.dmg',
        arch: 'Apple Silicon ARM64',
        badge: {
          en: 'Apple Silicon',
          id: 'Apple Silicon'
        },
        desc: {
          en: 'Native ARM64 DMG for Apple Silicon MacBooks, Mac mini, iMac, and Mac Studio. Intel Macs are not supported by this build.',
          id: 'Bundle DMG ARM64 native untuk MacBook, Mac mini, iMac, dan Mac Studio Apple Silicon. Mac Intel belum didukung oleh build ini.'
        }
      }
    ]
  },
  android: {
    id: 'android',
    name: 'Android',
    primaryPackageId: 'android-apk',
    ctaSubtext: {
      en: `v${v} • Android 7.0+ (ARM64) • Direct APK`,
      id: `v${v} • Android 7.0+ (ARM64) • APK Langsung`
    },
    packages: [
      {
        id: 'android-apk',
        name: 'SoraFy for Android (.apk)',
        ...releaseAsset('android-apk'),
        format: '.apk',
        arch: 'arm64-v8a • Android 7.0+',
        badge: {
          en: 'Recommended',
          id: 'Disarankan'
        },
        desc: {
          en: 'Built for the 64-bit ARM processors in nearly every phone and tablet sold since 2017.',
          id: 'Dibuat untuk prosesor ARM 64-bit yang dipakai hampir semua ponsel dan tablet sejak 2017.'
        }
      },
      {
        id: 'android-universal',
        name: 'Universal APK (all devices)',
        ...releaseAsset('android-universal'),
        format: '.apk',
        arch: 'arm64 • armv7 • x86 • x86_64',
        badge: {
          en: 'Universal',
          id: 'Universal'
        },
        desc: {
          en: 'Runs on older 32-bit phones, Chromebooks, and emulators. Pick this one if the standard APK will not install.',
          id: 'Berjalan di ponsel 32-bit lama, Chromebook, dan emulator. Pilih ini bila APK standar gagal dipasang.'
        }
      }
    ]
  },
  ios: {
    id: 'ios',
    name: 'iOS',
    primaryPackageId: 'ios-ipa',
    ctaSubtext: {
      en: `v${IOS_VERSION} beta • iOS 16.0+ (ARM64) • SideStore & TrollStore IPA`,
      id: `v${IOS_VERSION} beta • iOS 16.0+ (ARM64) • IPA untuk SideStore & TrollStore`
    },
    packages: [
      {
        id: 'ios-ipa',
        name: 'SoraFy for iOS (.ipa)',
        ...releaseAsset('ios-ipa', release.ios.assets),
        format: '.ipa',
        arch: 'arm64 • iOS 16.0+',
        version: IOS_VERSION,
        badge: {
          en: 'Beta',
          id: 'Beta'
        },
        desc: {
          en: `Older v${IOS_VERSION} build, unsigned, for sideloading with SideStore, Sideloadly, or TrollStore. It does not include the fixes in v${v}.`,
          id: `Build lama v${IOS_VERSION} tanpa tanda tangan, untuk sideload via SideStore, Sideloadly, atau TrollStore. Belum memuat perbaikan di v${v}.`
        }
      }
    ]
  }
};

export function detectPlatform(): PlatformId {
  if (typeof window === 'undefined') return 'windows';
  const ua = navigator.userAgent.toLowerCase();
  const plat = (navigator.platform || '').toLowerCase();

  if (ua.includes('android')) return 'android';
  if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) return 'ios';
  if (plat.includes('mac') || ua.includes('macintosh')) return 'macos';
  if (plat.includes('linux') || ua.includes('linux')) return 'linux';
  return 'windows';
}
