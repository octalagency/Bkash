export type JwtPayload = {
  sub: string;
  role: 'admin' | 'merchant';
  email: string;
};

export type AuthUser = {
  id: string;
  role: 'admin' | 'merchant';
  email: string;
};
