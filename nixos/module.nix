{ config, lib, pkgs, ... }:
let cfg = config.services.gadka-matrix;
in {
  options.services.gadka-matrix = {
    enable = lib.mkEnableOption "antlerpaw gadka Matrix homeserver";
    serverName = lib.mkOption { type = lib.types.str; example = "matrix.example.org"; description = "Matrix server name, public DNS name with TLS."; };
    webDomain = lib.mkOption { type = lib.types.str; example = "chat.example.org"; description = "Domain for the static web client."; };
    acmeEmail = lib.mkOption { type = lib.types.str; example = "admin@example.org"; description = "ACME contact email for TLS certificates."; };
    openRegistration = lib.mkOption { type = lib.types.bool; default = false; description = "Allow public registration. Keep false, humans create accounts by invite or admin token."; };
    port = lib.mkOption { type = lib.types.port; default = 6167; description = "Local Conduit port behind the reverse proxy."; };
  };

  config = lib.mkIf cfg.enable {
    services.matrix-conduit = {
      enable = true;
      settings.global = {
        server_name = cfg.serverName;
        address = "127.0.0.1";
        port = cfg.port;
        allow_registration = cfg.openRegistration;
        allow_federation = true;
        max_request_size = 20000000;
      };
    };

    security.acme = {
      acceptTerms = true;
      defaults.email = cfg.acmeEmail;
    };

    services.nginx = {
      enable = true;
      recommendedTlsSettings = true;
      recommendedProxySettings = true;
      virtualHosts.${cfg.serverName} = {
        enableACME = true;
        forceSSL = true;
        locations."/" = {
          proxyPass = "http://127.0.0.1:${toString cfg.port}";
          proxyWebsockets = true;
        };
        locations."/.well-known/matrix/server".extraConfig = ''
          default_type application/json;
          return 200 '{"m.server": "${cfg.serverName}:443"}';
        '';
        locations."/.well-known/matrix/client".extraConfig = ''
          default_type application/json;
          add_header Access-Control-Allow-Origin *;
          return 200 '{"m.homeserver": {"base_url": "https://${cfg.serverName}"}}';
        '';
      };
      virtualHosts.${cfg.webDomain} = {
        enableACME = true;
        forceSSL = true;
        root = ../web;
      };
    };

    networking.firewall.allowedTCPPorts = [ 80 443 ];
  };
}
