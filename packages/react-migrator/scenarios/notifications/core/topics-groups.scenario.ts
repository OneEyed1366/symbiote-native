// Topics, channel groups, the next trigger date and the dropped-notifications event
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addNotificationsDroppedListener,
  deleteNotificationChannelGroupAsync,
  getNextTriggerDateAsync,
  getNotificationChannelGroupAsync,
  getNotificationChannelGroupsAsync,
  subscribeToTopicAsync,
  unsubscribeFromTopicAsync,
} from './index';

type IListener = () => void;

const topicSubscriptionModule = vi.hoisted(() => ({
  subscribeToTopicAsync: vi.fn(async (_topic: string): Promise<null> => null),
  unsubscribeFromTopicAsync: vi.fn(
    async (_topic: string): Promise<null> => null,
  ),
}));

const GROUP = { id: 'news', name: 'News', channels: [] };

const notificationChannelGroupManager = vi.hoisted(() => ({
  getNotificationChannelGroupsAsync: vi.fn(async () => [GROUP]),
  getNotificationChannelGroupAsync: vi.fn(async (_id: string) => GROUP),
  deleteNotificationChannelGroupAsync: vi.fn(
    async (_id: string): Promise<void> => undefined,
  ),
}));

const NEXT_TRIGGER = 1_700_000_000_000;

const notificationScheduler = vi.hoisted(() => ({
  getNextTriggerDateAsync: vi.fn(
    async (_trigger: unknown): Promise<number | null> => 1_700_000_000_000,
  ),
}));

const notificationsEmitterModule = vi.hoisted(() => {
  const listeners = new Map<string, Set<IListener>>();
  return {
    addListener: vi.fn((event: string, listener: IListener) => {
      const held = listeners.get(event) ?? new Set<IListener>();
      held.add(listener);
      listeners.set(event, held);
      return { remove: () => void held.delete(listener) };
    }),
    emit(event: string): void {
      for (const listener of listeners.get(event) ?? []) listener();
    },
  };
});

vi.mock('./native-modules', () => ({
  topicSubscriptionModule,
  notificationChannelGroupManager,
  notificationScheduler,
  notificationsEmitterModule,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const UNAVAILABLE = { code: 'ERR_UNAVAILABLE' };

describe('topic subscriptions', () => {
  it('subscribes to the topic it is given', async () => {
    await subscribeToTopicAsync('news');

    expect(topicSubscriptionModule.subscribeToTopicAsync).toHaveBeenCalledWith(
      'news',
    );
  });

  it('unsubscribes from the topic it is given', async () => {
    await unsubscribeFromTopicAsync('news');

    expect(
      topicSubscriptionModule.unsubscribeFromTopicAsync,
    ).toHaveBeenCalledWith('news');
  });

  it('is refused when the native side has no topics', async () => {
    const original = topicSubscriptionModule.subscribeToTopicAsync;
    Reflect.set(topicSubscriptionModule, 'subscribeToTopicAsync', undefined);

    await expect(subscribeToTopicAsync('news')).rejects.toMatchObject(
      UNAVAILABLE,
    );

    Reflect.set(topicSubscriptionModule, 'subscribeToTopicAsync', original);
  });
});

describe('channel groups', () => {
  it('lists the groups the native side holds', async () => {
    expect(await getNotificationChannelGroupsAsync()).toEqual([GROUP]);
  });

  it('reads one group by its id', async () => {
    expect(await getNotificationChannelGroupAsync('news')).toEqual(GROUP);
    expect(
      notificationChannelGroupManager.getNotificationChannelGroupAsync,
    ).toHaveBeenCalledWith('news');
  });

  it('deletes one group by its id', async () => {
    await deleteNotificationChannelGroupAsync('news');

    expect(
      notificationChannelGroupManager.deleteNotificationChannelGroupAsync,
    ).toHaveBeenCalledWith('news');
  });

  it('is refused when the native side cannot read a group', async () => {
    const original =
      notificationChannelGroupManager.getNotificationChannelGroupAsync;
    Reflect.set(
      notificationChannelGroupManager,
      'getNotificationChannelGroupAsync',
      undefined,
    );

    await expect(
      getNotificationChannelGroupAsync('news'),
    ).rejects.toMatchObject(UNAVAILABLE);

    Reflect.set(
      notificationChannelGroupManager,
      'getNotificationChannelGroupAsync',
      original,
    );
  });
});

describe('getNextTriggerDateAsync', () => {
  it('answers with the date the native side computes for the trigger', async () => {
    const trigger = { type: 'timeInterval', seconds: 60 };

    expect(await getNextTriggerDateAsync(trigger)).toBe(NEXT_TRIGGER);
    expect(notificationScheduler.getNextTriggerDateAsync).toHaveBeenCalledWith(
      expect.objectContaining(trigger),
    );
  });

  it('answers null when the native side has no next date', async () => {
    notificationScheduler.getNextTriggerDateAsync.mockResolvedValueOnce(null);

    expect(
      await getNextTriggerDateAsync({ type: 'timeInterval', seconds: 60 }),
    ).toBeNull();
  });
});

describe('addNotificationsDroppedListener', () => {
  it('calls the listener each time the system drops notifications', () => {
    const dropped = vi.fn();

    addNotificationsDroppedListener(dropped);
    notificationsEmitterModule.emit('onNotificationsDeleted');
    notificationsEmitterModule.emit('onNotificationsDeleted');

    expect(dropped).toHaveBeenCalledTimes(2);
  });

  it('stops calling the listener once the subscription is removed', () => {
    const dropped = vi.fn();

    addNotificationsDroppedListener(dropped).remove();
    notificationsEmitterModule.emit('onNotificationsDeleted');

    expect(dropped).not.toHaveBeenCalled();
  });
});
