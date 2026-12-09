ARG BUILD_FROM
FROM $BUILD_FROM

# Nur Python-Standardbibliothek nötig (SQLite ist dabei)
RUN apk add --no-cache python3 tzdata

COPY server.py /app/server.py
COPY fitsync /app/fitsync
# CI kopiert schema/tables.json nach addon/tables.json (Server validiert gegen diese Datei)
COPY tables.json /app/tables.json
# Web-Bundle (CI kopiert web/dist nach addon/static) und Inhaltspaket (CI: content → addon/content)
COPY static /app/static
COPY content /app/content
WORKDIR /app

ARG FITNESS_VERSION=0.0.0-dev
ENV FITNESS_VERSION=$FITNESS_VERSION

CMD ["python3", "-u", "/app/server.py"]
