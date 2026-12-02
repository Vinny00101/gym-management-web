#!/bin/sh
# Executado pela imagem oficial do NGINX antes de iniciar: recarrega a configuração
# a cada 12 h para aplicar o certificado renovado pelo serviço certbot.
(while :; do sleep 43200; nginx -s reload; done) &
