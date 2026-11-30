import type { IUser } from '../models/user';

declare global {
  namespace Express {
    interface Request {
      songlibUser?: IUser;
    }
  }
}

export {};
