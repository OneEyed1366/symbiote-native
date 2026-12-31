// The navigation bar under the shared cases, on upstream and every copy
import { vi } from 'vitest';
import { componentScreen } from '../../shared/component-screen.fixture';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such files: the oracle puts the mounts of the framework it is running here
import { mountComponentTarget } from '../../shared/mount-component-target.fixture';
import { mountTarget } from '../../shared/mount-target.fixture';
import { describeNavigationBar, native } from '../navigation-bar.fixture';
import {
  NavigationBar,
  addVisibilityListener,
  getVisibilityAsync,
  setStyle,
  setVisibilityAsync,
  useVisibility,
} from './index';

vi.mock('./native-module', () => ({ expoNavigationBar: native }));

describeNavigationBar(
  hookScreen(mountTarget),
  {
    NavigationBar,
    useVisibility,
    getVisibilityAsync,
    setVisibilityAsync,
    addVisibilityListener,
    setStyle,
  },
  componentScreen(mountComponentTarget),
);
