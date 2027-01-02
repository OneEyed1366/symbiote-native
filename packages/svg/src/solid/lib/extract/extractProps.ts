import extractFill from './extractFill';
import extractStroke from './extractStroke';
import extractTransform from '../../../core/lib/extract/extractTransform';
import extractResponder from './extractResponder';
import extractOpacity from '../../../core/lib/extract/extractOpacity';
import { idPattern } from '../../../core/lib/util';
import type {
  ClipProps,
  ColorProps,
  extractedProps,
  FillProps,
  NumberProp,
  ResponderProps,
  StrokeProps,
  TransformProps,
} from '../../../core/lib/extract/types';
export function propsAndStyles(
  props: object & {
    style?: [] | unknown;
  },
) {
  const { style } = props;
  return style
    ? {
        ...(Array.isArray(style) ? Object.assign({}, ...style) : style),
        ...props,
      }
    : props;
}
function getMarker(marker?: string) {
  if (!marker) {
    return undefined;
  }
  const matched = marker.match(idPattern);
  return matched ? matched[1] : undefined;
}
export default function extractProps(
  props: {
    id?: string;
    mask?: string;
    filter?: string;
    marker?: string;
    markerStart?: string;
    markerMid?: string;
    markerEnd?: string;
    clipPath?: string;
    display?: string;
    opacity?: NumberProp;
    onLayout?: () => void;
    testID?: string;
    accessibilityLabel?: string;
    accessible?: boolean;
  } & TransformProps &
    ResponderProps &
    StrokeProps &
    FillProps &
    ColorProps &
    ClipProps,
  ref: object,
) {
  const { opacity, onLayout, display } = props;
  const extracted: extractedProps = {};
  const inherited: string[] = [];
  extractResponder(extracted, props, ref);
  extractFill(extracted, props, inherited);
  extractStroke(extracted, props, inherited);
  if (props.color) {
    extracted.color = props.color;
  }
  if (inherited.length) {
    extracted.propList = inherited;
  }
  const matrix = extractTransform(props);
  if (matrix !== null) {
    extracted.matrix = matrix;
  }
  if (opacity != null) {
    extracted.opacity = extractOpacity(opacity);
  }
  if (display != null) {
    extracted.display = display === 'none' ? 'none' : undefined;
  }
  if (onLayout) {
    extracted.onSvgLayout = onLayout;
  }
  extractMetadata(extracted, props);
  extractReferences(extracted, props);
  return extracted;
}
// Keep optional metadata and references separate so their rules stay readable
function extractMetadata(extracted: extractedProps, props: Parameters<typeof extractProps>[0]) {
  const { id, marker, markerStart = marker, markerMid = marker, markerEnd = marker,
    testID, accessibilityLabel, accessible } = props;
  if (markerStart) {
    extracted.markerStart = getMarker(markerStart);
  }
  if (markerMid) {
    extracted.markerMid = getMarker(markerMid);
  }
  if (markerEnd) {
    extracted.markerEnd = getMarker(markerEnd);
  }
  if (id) {
    extracted.name = String(id);
  }
  if (testID) {
    extracted.testID = testID;
  }
  if (accessibilityLabel) {
    extracted.accessibilityLabel = accessibilityLabel;
  }
  if (accessible) {
    extracted.accessible = accessible;
  }
}

function extractReferences(extracted: extractedProps, props: Parameters<typeof extractProps>[0]) {
  const { clipRule, clipPath, mask, filter } = props;
  if (clipRule) {
    extracted.clipRule = clipRule === 'evenodd' ? 0 : 1;
  }
  if (clipPath) {
    const matched = clipPath.match(idPattern);
    if (matched) {
      extracted.clipPath = matched[1];
    } else {
      console.warn(
        'Invalid `clipPath` prop, expected a clipPath like "#id", but got: "' +
          clipPath +
          '"',
      );
    }
  }
  if (mask) {
    const matched = mask.match(idPattern);
    if (matched) {
      extracted.mask = matched[1];
    } else {
      console.warn(
        'Invalid `mask` prop, expected a mask like "#id", but got: "' +
          mask +
          '"',
      );
    }
  }
  if (filter) {
    const matched = filter.match(idPattern);
    if (matched) {
      extracted.filter = matched[1];
    } else {
      console.warn(
        'Invalid `filter` prop, expected a filter like "#id", but got: "' +
          filter +
          '"',
      );
    }
  }
}

export function extract(
  instance: object,
  props: object & {
    style?: [] | unknown;
  },
) {
  return extractProps(propsAndStyles(props), instance);
}
export function withoutXY(
  instance: object,
  props: object & {
    style?: [] | unknown;
  },
) {
  return extractProps(
    {
      ...propsAndStyles(props),
      x: null,
      y: null,
    },
    instance,
  );
}
