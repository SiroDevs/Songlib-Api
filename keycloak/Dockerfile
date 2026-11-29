ARG KEYCLOAK_VERSION=26.8.2

FROM quay.io/keycloak/keycloak:${KEYCLOAK_VERSION} AS builder

ENV KC_DB=postgres
ENV KC_FEATURES=stateless
WORKDIR /opt/keycloak
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:${KEYCLOAK_VERSION}

COPY --from=builder /opt/keycloak/ /opt/keycloak/
COPY start-keycloak.sh /opt/keycloak/bin/start-keycloak.sh
COPY songlib-realm.json /opt/keycloak/data/import/songlib-realm.json
RUN chmod 755 /opt/keycloak/bin/start-keycloak.sh

ENV KC_DB=postgres
ENV KC_FEATURES=stateless
ENV KC_HTTP_ENABLED=true
ENV KC_HTTP_HOST=0.0.0.0
ENV KC_HTTP_RELATIVE_PATH=/keycloak
ENV KC_PROXY_HEADERS=xforwarded
ENV KC_HOSTNAME_STRICT=true

ENTRYPOINT ["/opt/keycloak/bin/start-keycloak.sh"]
