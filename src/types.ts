/** A component as Discord's API takes it. Kept loose: the renderer reads only what it knows. */
export interface Component {
  type: number;
  [field: string]: any;
}

/** A discord.js builder, or anything else that turns into plain data with toJSON(). */
export interface JsonLike {
  toJSON(): unknown;
}

export interface MessageData {
  content?: string;
  components?: Component[];
  embeds?: unknown[];
  flags?: number;
}

export interface ModalData {
  title: string;
  custom_id?: string;
  components: Component[];
}

export type MessageInput =
  | MessageData
  | Component
  | JsonLike
  | ReadonlyArray<Component | JsonLike>
  | { content?: string; components?: ReadonlyArray<Component | JsonLike>; embeds?: unknown[]; flags?: number };

export type ModalInput = ModalData | JsonLike;

export interface Screen {
  title?: string;
  message?: MessageInput;
  modal?: ModalInput;
  /** Shows the "only you can see this" footer. Also set by the ephemeral message flag. */
  ephemeral?: boolean;
  /** A short badge next to the title, such as "new". */
  tag?: string;
  /** The flow (id or title) that draws this screen. Other flows only mention it. */
  home?: string;
}
