// The commands a native component spec declares, sent to the view the engine committed
import { dispatchViewCommand } from './imperative';
import type { ISymbioteNode } from './node';

type IViewCommands<T> = {
  [K in keyof T]: T[K] extends (
    ref: infer Ref,
    ...args: infer Args
  ) => infer Result
    ? (ref: Ref | null | undefined, ...args: Args) => Result
    : T[K];
};

// Takes the place of RN's builder, whose dispatch goes through React's renderer
export function codegenNativeCommands<T extends object>(options: {
  supportedCommands: readonly (keyof T & string)[];
}): IViewCommands<T> {
  const commands = Object.create(null);
  for (const command of options.supportedCommands) {
    commands[command] = (
      ref: ISymbioteNode | null | undefined,
      ...args: unknown[]
    ): void => {
      if (ref == null)
        throw new TypeError(`Cannot dispatch ${command} without a native view`);
      dispatchViewCommand(ref, command, args);
    };
  }
  return commands;
}
