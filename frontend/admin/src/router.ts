

type RenderMain = () => Promise<void>;
type RenderLogin = () => void;
type RenderAcceptInvite = (token: string) => Promise<void>;

const handlers = {
  main: (async () => undefined) as RenderMain,
  login: (() => undefined) as RenderLogin,
  invite: (async (_token: string) => undefined) as RenderAcceptInvite,
};

export function registerRouter(next: Partial<typeof handlers>): void {
  Object.assign(handlers, next);
}

export function renderMain(): Promise<void> {
  return handlers.main();
}

export function renderLogin(): void {
  handlers.login();
}

export function renderAcceptInvite(token: string): Promise<void> {
  return handlers.invite(token);
}