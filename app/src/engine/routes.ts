export interface Route {
  screen: string;
  when?: string;
}

/** Where each builder leads, filled in by `.to()`. */
export const routes = new WeakMap<object, Route[]>();
