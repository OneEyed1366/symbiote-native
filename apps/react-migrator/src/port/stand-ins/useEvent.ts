// `useEvent` of `expo`, which an app of ours does not depend on: a port takes it from here
import { useEffect, useState } from 'react';

type IEmitter<TName extends string, TPayload> = {
  addListener(
    name: TName,
    listener: (payload: TPayload) => void,
  ): { remove(): void };
};

export function useEvent<TName extends string, TPayload>(
  eventEmitter: IEmitter<TName, TPayload>,
  eventName: TName,
  initialValue: TPayload,
): TPayload;
export function useEvent<TName extends string, TPayload>(
  eventEmitter: IEmitter<TName, TPayload>,
  eventName: TName,
  initialValue?: null,
): TPayload | null;
export function useEvent<TName extends string, TPayload>(
  eventEmitter: IEmitter<TName, TPayload>,
  eventName: TName,
  initialValue: TPayload | null = null,
): TPayload | null {
  const [event, setEvent] = useState<TPayload | null>(initialValue);

  useEffect(() => {
    const subscription = eventEmitter.addListener(eventName, setEvent);
    return () => subscription.remove();
  }, [eventEmitter, eventName]);

  return event;
}
