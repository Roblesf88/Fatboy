# Kiosco C para internet: la pagina y api.php. Las claves llegan por variables
# de entorno (CLAVE_NOTEBOOK y CLAVE_KIOSCO).
FROM php:8.3-apache
RUN printf 'post_max_size=20M\nexpose_php=Off\n' > /usr/local/etc/php/conf.d/fatboy.ini \
 && mkdir /var/www/datos && chown www-data:www-data /var/www/datos && chmod 700 /var/www/datos
COPY index.html api.php /var/www/html/
