{
  description = "antlerpaw gadka Matrix homeserver, Conduit in Nix, no Kubernetes";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-25.05";
  };

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forAll = f: nixpkgs.lib.genAttrs systems (system: f system);
    in
    {
      packages = forAll (system:
        let pkgs = import nixpkgs { inherit system; };
        in {
          default = pkgs.matrix-conduit;
          conduit = pkgs.matrix-conduit;
          web = pkgs.stdenv.mkDerivation {
            pname = "gadka-matrix-web";
            version = "0.1.0";
            src = ./web;
            installPhase = "mkdir -p $out && cp -r . $out/";
          };
        });

      nixosModules.default = import ./nixos/module.nix;
      nixosModules.gadka-matrix = import ./nixos/module.nix;

      nixosConfigurations.gadka = nixpkgs.lib.nixosSystem {
        system = "x86_64-linux";
        modules = [
          self.nixosModules.default
          {
            services.gadka-matrix = {
              enable = true;
              serverName = "matrix.example.org";
              webDomain = "chat.example.org";
              acmeEmail = "admin@example.org";
              openRegistration = false;
            };
            system.stateVersion = "25.05";
            fileSystems."/" = { device = "/dev/disk/by-label/nixos"; fsType = "ext4"; };
            boot.loader.grub.devices = [ "/dev/sda" ];
          }
        ];
      };

      checks = forAll (system:
        let pkgs = import nixpkgs { inherit system; };
        in {
          web-files = pkgs.runCommand "gadka-matrix-web-check" { } ''
            test -f ${./web/index.html}
            test -f ${./web/config.json}
            grep -q "gadka" ${./web/index.html}
            touch $out
          '';
        });
    };
}
