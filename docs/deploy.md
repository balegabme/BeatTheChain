# Running it on a server

For a Linux server with systemd, Git, Node.js 22 or newer and [Caddy](https://caddyserver.com/docs/install), which gets the HTTPS certificate by itself. Browser wallets need HTTPS. The server process used up to 125 MB of memory in a local test.

Replace `beat.example.com` with your domain. Its DNS record has to point to the server, and ports 80 and 443 have to be open.

## Install

    sudo useradd --system --create-home --home-dir /opt/beat beat
    sudo -Hu beat git clone https://github.com/balegabme/BeatTheChain.git /opt/beat/app
    cd /opt/beat/app
    sudo -Hu beat npm ci
    sudo -Hu beat npm run build

If the build runs out of memory, run it on another machine and copy the `public` folder over.

## Service

Save this as `/etc/systemd/system/beat.service`. Check the path of Node with `which node`.

    [Unit]
    Description=Beat the chain
    After=network-online.target
    Wants=network-online.target

    [Service]
    User=beat
    WorkingDirectory=/opt/beat/app
    Environment=PROXIED=1
    Environment=SITE=https://beat.example.com
    ExecStart=/usr/bin/node src/server/index.js
    Restart=always

    [Install]
    WantedBy=multi-user.target

Then start it:

    sudo systemctl daemon-reload
    sudo systemctl enable --now beat
    curl -I http://127.0.0.1:4180

## HTTPS

Add this to `/etc/caddy/Caddyfile` and run `sudo systemctl reload caddy`:

    beat.example.com {
        encode zstd gzip
        reverse_proxy 127.0.0.1:4180
    }

## Coins and backups

The first start creates new faucet keys in `/opt/beat/app/data`. Stellar fills itself. For the other chains, `sudo -Hu beat npm run faucet` prints the addresses to fill. To keep a faucet you already have, copy its `data` folder over before the first start.

That folder also holds the saved results. Back it up, and don't publish it.

## Update

    cd /opt/beat/app
    sudo -Hu beat git pull
    sudo -Hu beat npm ci
    sudo -Hu beat npm run build
    sudo systemctl restart beat
