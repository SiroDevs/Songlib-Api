export const keycloakSecurityScheme = {
  KeycloakBearer: {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: 'Keycloak access token for user authentication',
  },
};

export const keycloakAuthPaths = {
  '/auth/session': {
    post: {
      tags: ['Authentication'],
      summary: 'Create or resolve the signed-in SongLib user',
      description: 'Pass a Keycloak access token. The API verifies it and links verified existing email accounts.',
      security: [{ KeycloakBearer: [] }],
      responses: {
        200: { description: 'MongoDB user record for this Keycloak identity' },
        401: { description: 'Missing or invalid Keycloak access token' },
        409: { description: 'Email is already linked to another Keycloak identity' },
      },
    },
  },
};
