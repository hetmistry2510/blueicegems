# ---------- Aurum ERP frontend (static files served by nginx) ----------
FROM nginx:1.27-alpine
RUN rm -f /etc/nginx/conf.d/default.conf
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY index.html /usr/share/nginx/html/index.html
COPY css    /usr/share/nginx/html/css
COPY js     /usr/share/nginx/html/js
COPY images /usr/share/nginx/html/images
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
