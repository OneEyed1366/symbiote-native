import Path from './Path';
import Shape from './Shape';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import extractPolyPoints from '../../core/lib/extract/extractPolyPoints';
export interface PolylineProps extends CommonPathProps {
  opacity?: NumberProp;
  points?: string | ReadonlyArray<NumberProp>;
}
export default class Polyline extends Shape<PolylineProps> {
  static displayName = 'Polyline';
  static defaultProps = {
    points: ''
  };
  override setNativeProps = (props: PolylineProps & {
    d?: string;
  }) => {
    const {
      points
    } = props;
    if (points) {
      props.d = `M${extractPolyPoints(points)}`;
    }
    this.root && this.root.setNativeProps(props);
  };
  override render() {
    const {
      props
    } = this;
    const {
      points
    } = props;
    return <Path ref={this.refMethod as (instance: Path | null) => void} d={points && `M${extractPolyPoints(points)}`} {...props} />;
  }
}
