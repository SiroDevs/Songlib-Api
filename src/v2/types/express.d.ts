import type { IUser } from '../models/user';
import type { KeycloakClaims } from '../services/keycloakTokenService';

declare global {
  namespace Express {
    interface Request {
      songlibUser?: IUser;
      keycloakClaims?: KeycloakClaims;
    }
  }
}

export {};
