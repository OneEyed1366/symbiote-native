import { useState } from 'react';
import {
  createEventHandler,
  type IEventHandler,
  type IEventHandlerResult,
} from '../../core/event-handlers';

export type { IEventHandler };

// Both callable like upstream and carries `workletEventHandler` for animated view props
export function useEvent<
  Event extends object,
  Context extends Record<string, unknown> = never,
>(
  handler: IEventHandler<Event, Context>,
  eventNames: readonly string[] = [],
  rebuild = false,
): IEventHandlerResult<Event, Context> {
  const [controller] = useState(() =>
    createEventHandler<Event, Context>(handler, [...eventNames]),
  );
  return controller.refresh(handler, [...eventNames], rebuild);
}
