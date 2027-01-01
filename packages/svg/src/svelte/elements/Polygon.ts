import { keptElement } from '@symbiote-native/svelte/port-runtime';
import Path from './Path';
import { type PathElement } from './Path';
import Shape from './Shape';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import extractPolyPoints from '../../core/lib/extract/extractPolyPoints';
export interface PolygonProps extends CommonPathProps {
  opacity?: NumberProp;
  points?: string | ReadonlyArray<NumberProp>;
}
export class PolygonElement extends Shape<PolygonProps> {
  static displayName = 'Polygon';
  static override defaultProps = {
    points: '',
  };
  override setNativeProps = (
    props: PolygonProps & {
      d?: string;
    },
  ) => {
    const { points } = props;
    if (points) {
      props.d = `M${extractPolyPoints(points)}z`;
    }
    this.root && this.root.setNativeProps(props);
  };
  render() {
    const { props } = this;
    const { points } = props;
    return this.drawn({
      type: Path,
      props: {
        ref: this.refMethod as (instance: PathElement | null) => void,
        d: points && `M${extractPolyPoints(points)}z`,
        ...props,
      },
    });
  }
}
const Polygon = keptElement(PolygonElement);
export default Polygon;
