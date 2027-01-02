// How a component with no view registers with a reader of its children, which queries them all
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import type { IPortRuntime } from '../vue-sfc/hooks.ts';
import { ANGULAR_API } from './reactivity.ts';
import type { IAngularApi } from './reactivity.ts';

export type IRegistryLines = {
  decorator: string[];
  members: string[];
  apis: IAngularApi[];
  runtime: IPortRuntime[];
};

export function registryLines(
  name: string,
  isHeadless: boolean,
  readsChildren: boolean,
  tracksProjected = false,
): IRegistryLines {
  const provider = `{ provide: ${PORT_RUNTIME.portedChild}, useExisting: forwardRef(() => ${name}) }`;
  const query = `contentChildren(${PORT_RUNTIME.portedChild})`;
  const providers = isHeadless ? [provider] : [];
  if (readsChildren)
    providers.push(
      `{ provide: ${PORT_RUNTIME.portedChild}.reader, useValue: true }`,
    );
  const members = [
    ...(readsChildren
      ? [`  protected override readonly registered = ${query};`]
      : []),
    ...(tracksProjected
      ? ['  protected override readonly tracksProjected = true;']
      : []),
  ];
  return {
    decorator: providers.length
      ? [`  providers: [${providers.join(', ')}],`]
      : [],
    members,
    apis: [
      ...(isHeadless ? [ANGULAR_API.forwardRef] : []),
      ...(readsChildren ? [ANGULAR_API.contentChildren] : []),
    ],
    runtime: isHeadless ? [PORT_RUNTIME.portedChild] : [],
  };
}
