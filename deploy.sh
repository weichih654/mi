#!/bin/sh
set -eu
host=weichih654@172.17.74.112
ssh "$host" 'mkdir -p ~/mi/public'
scp Dockerfile Caddyfile compose.yaml .dockerignore package*.json server.js client.js group.js erase.js image.js "$host:mi/"
scp public/index.html public/style.css "$host:mi/public/"
ssh "$host" 'cd mi && docker compose up -d --build && docker compose ps'
