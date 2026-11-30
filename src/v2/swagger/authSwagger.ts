const errorResponse = (description: string) => ({ description });

const emailBody = (extra: Record<string, unknown> = {}, required: string[] = ['email']) => ({
  required: true,
  content: {
    'application/json': {
      schema: { type: 'object', required, properties: { email: { type: 'string' }, ...extra } },
    },
  },
});

export const bearerSecurityScheme = {
  UserBearer: {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: 'Access token returned by /auth/verify-code or /auth/refresh',
  },
};

export const authPaths = {
  '/auth/request-code': {
    post: {
      tags: ['Authentication'],
      summary: 'Email a one-time sign-in code',
      requestBody: emailBody(),
      responses: {
        200: { description: 'Code sent' },
        400: errorResponse('Invalid email (code: invalid_email)'),
        429: errorResponse('Too many requests (code: rate_limited)'),
        502: errorResponse('Email could not be sent (code: send_failed)'),
      },
    },
  },
  '/auth/verify-code': {
    post: {
      tags: ['Authentication'],
      summary: 'Exchange an emailed code for tokens. Creates the account on first sign-in',
      requestBody: emailBody({ code: { type: 'string' } }, ['email', 'code']),
      responses: {
        200: { description: 'accessToken, refreshToken, expiresIn and the user record' },
        401: errorResponse('Wrong or expired code (code: invalid_code)'),
        429: errorResponse('Too many wrong attempts (code: too_many_attempts)'),
      },
    },
  },
  '/auth/refresh': {
    post: {
      tags: ['Authentication'],
      summary: 'Rotate a refresh token for a new token pair',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { type: 'object', required: ['refreshToken'], properties: { refreshToken: { type: 'string' } } },
          },
        },
      },
      responses: {
        200: { description: 'accessToken, refreshToken and expiresIn' },
        401: errorResponse('Refresh token invalid or expired (code: invalid_refresh_token)'),
      },
    },
  },
  '/auth/logout': {
    post: {
      tags: ['Authentication'],
      summary: 'Revoke the refresh token family for this sign-in',
      responses: { 200: { description: 'Signed out' } },
    },
  },
  '/auth/me': {
    get: {
      tags: ['Authentication'],
      summary: 'Get the signed-in user',
      security: [{ UserBearer: [] }],
      responses: { 200: { description: 'User record' }, 401: errorResponse('Invalid token') },
    },
  },
  '/auth/account': {
    delete: {
      tags: ['Authentication'],
      summary: 'Permanently delete the signed-in account and its data',
      security: [{ UserBearer: [] }],
      responses: { 200: { description: 'Account deleted' }, 401: errorResponse('Invalid token') },
    },
  },
};
