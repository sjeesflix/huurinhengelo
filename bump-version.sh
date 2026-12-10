#!/bin/sh
# Zet een nieuw versienummer op alle bestanden, zodat browsers na een update meteen de nieuwe versie laden.
V=$(date +%Y%m%d%H%M)
sed -i -E "s#(js/app\.js|css/style\.css)\?v=[0-9]+#\1?v=$V#g" index.html
sed -i -E "s#(\./(data|fields|config)\.js)\?v=[0-9]+#\1?v=$V#g" js/*.js
echo "versie $V"
