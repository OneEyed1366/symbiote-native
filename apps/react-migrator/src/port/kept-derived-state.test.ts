import { describe, expect, it } from 'vitest';
import {
  PortedComponent,
  renderPorted,
} from '@symbiote-native/engine/port-runtime';

type IVisibleProps = { isVisible: boolean };
type IVisibleState = { isVisible: boolean; showContent: boolean };

class VisibleBox extends PortedComponent<IVisibleProps, IVisibleState> {
  static getDerivedStateFromProps(props: IVisibleProps, state: IVisibleState) {
    if (!state.isVisible && props.isVisible) {
      return { isVisible: true, showContent: true };
    }
    return null;
  }

  state: IVisibleState = {
    isVisible: false,
    showContent: false,
  };

  render() {
    return this.state;
  }
}

describe('PortedComponent renderPorted getDerivedStateFromProps', () => {
  it('derives initial state before the first render', () => {
    const box = new VisibleBox({ isVisible: true });
    expect(renderPorted(box)).toMatchObject({
      isVisible: true,
      showContent: true,
    });
  });

  it('derives state when a new props object replaces the old one', () => {
    const box = new VisibleBox({ isVisible: false });
    expect(renderPorted(box)).toMatchObject({ isVisible: false });
    Reflect.set(box, 'props', { isVisible: true });
    expect(renderPorted(box)).toMatchObject({
      isVisible: true,
      showContent: true,
    });
  });

  it('derives state when a live props proxy mutates without changing identity', () => {
    const target = { isVisible: false };
    const box = new VisibleBox(target);
    expect(renderPorted(box)).toMatchObject({ isVisible: false });
    target.isVisible = true;
    expect(renderPorted(box)).toMatchObject({
      isVisible: true,
      showContent: true,
    });
  });

  it('re-applies derived state after setState and keeps null result state', () => {
    const box = new VisibleBox({ isVisible: false });
    box.state = { isVisible: true, showContent: true };
    box.setState({ showContent: false });
    expect(renderPorted(box)).toMatchObject({
      isVisible: true,
      showContent: false,
    });
  });

  it('runs a plain IDrawing render unchanged', () => {
    const plain = {
      props: {},
      forceUpdate() {},
      reportMounted() {},
      reportUpdated() {},
      render: () => 42,
    };
    expect(renderPorted(plain)).toBe(42);
  });
});
