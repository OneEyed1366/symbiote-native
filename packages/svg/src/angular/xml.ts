import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { createState } from '@symbiote-native/angular/port-runtime';
import { drawData } from '@symbiote-native/engine/port-runtime';
import { runEffect } from '@symbiote-native/angular/port-runtime';
import { shownValue } from '@symbiote-native/angular/port-runtime';
import {
  Component,
  Input,
  NO_ERRORS_SCHEMA,
  TemplateRef,
  computed,
} from '@angular/core';
import type { Signal } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import type { ComponentProps } from 'react';
import { fetchText } from '../core/utils/fetchData';
import type { SvgProps } from './elements/Svg';
import { tags } from './xmlTags';
function missingTag() {
  return null;
}
type ITag = import('@angular/core').Type<
  Partial<ComponentProps<(typeof tags)[keyof typeof tags]>>
>;
export type IAST = {
  tag: string;
  style?: IStyles;
  styles?: string;
  priority?: Map<string, boolean | undefined>;
  parent: IAST | null;
  children:
    | (IAST | string)[]
    | (
        | TemplateRef<unknown>
        | {
            type: string | object;
            props: object;
            children?: unknown;
          }
        | string
      )[];
  props: {
    [prop: string]: IStyles | string | undefined;
  };
  Tag: ITag;
};
export type IXmlAST = IAST & {
  children: (IXmlAST | string)[];
  parent: IXmlAST | null;
};
export type IJsxAST = IAST & {
  children: (
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      }
    | string
  )[];
};
export type IAdditionalProps = {
  onError?: (error: Error) => void;
  override?: object;
  onLoad?: () => void;
  fallback?:
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      };
};
export type IUriProps = SvgProps & {
  uri: string | null;
} & IAdditionalProps;
export type IUriState = {
  xml: string | null;
};
export type IXmlProps = SvgProps & {
  xml: string | null;
} & IAdditionalProps;
export type IXmlState = {
  ast: IJsxAST | null;
};
export type IAstProps = SvgProps & {
  ast: IJsxAST | null;
} & IAdditionalProps;
function setupSvgAst(_inputs: Signal<Partial<IAstProps>>) {
  const _bound = computed(() => {
    const { ast, override } = _inputs();
    return {
      ast,
      override,
    };
  });
  const ast = computed(() => PortedElement.required(_bound().ast, 'ast'));
  const override = computed(() => _bound().override);
  const innerProps = computed(() => {
    const _ast = ast();
    if (!_ast) throw new Error('read behind its guard');
    return _ast.props;
  });
  const children = computed(() => {
    const _ast2 = ast();
    if (!_ast2) throw new Error('read behind its guard');
    return _ast2.children;
  });
  const Svg = tags.svg;
  return {
    drawn0Outlet: computed(() =>
      ast()
        ? {
            type: Svg,
            inputs: {
              forwardedProps: {
                ...innerProps(),
                ...override(),
                children: children(),
              },
            },
          }
        : null,
    ),
  };
}
export
@Component({
  selector: 'SvgAst',
  standalone: true,
  imports: [NgComponentOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (scope.drawn0Outlet(); as local) { <ng-container [ngComponentOutlet]="local.type" [ngComponentOutletInputs]="local.inputs" /> }',
})
class SvgAst extends PortedElement<IAstProps, ReturnType<typeof setupSvgAst>> {
  @Input()
  color?: IAstProps['color'] = undefined;
  @Input()
  fill?: IAstProps['fill'] = undefined;
  @Input()
  fillOpacity?: IAstProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: IAstProps['fillRule'] = undefined;
  @Input()
  stroke?: IAstProps['stroke'] = undefined;
  @Input()
  strokeWidth?: IAstProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: IAstProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: IAstProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: IAstProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: IAstProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: IAstProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: IAstProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: IAstProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: IAstProps['clipRule'] = undefined;
  @Input()
  clipPath?: IAstProps['clipPath'] = undefined;
  @Input()
  translate?: IAstProps['translate'] = undefined;
  @Input()
  translateX?: IAstProps['translateX'] = undefined;
  @Input()
  translateY?: IAstProps['translateY'] = undefined;
  @Input()
  origin?: IAstProps['origin'] = undefined;
  @Input()
  originX?: IAstProps['originX'] = undefined;
  @Input()
  originY?: IAstProps['originY'] = undefined;
  @Input()
  scale?: IAstProps['scale'] = undefined;
  @Input()
  scaleX?: IAstProps['scaleX'] = undefined;
  @Input()
  scaleY?: IAstProps['scaleY'] = undefined;
  @Input()
  skew?: IAstProps['skew'] = undefined;
  @Input()
  skewX?: IAstProps['skewX'] = undefined;
  @Input()
  skewY?: IAstProps['skewY'] = undefined;
  @Input()
  rotation?: IAstProps['rotation'] = undefined;
  @Input()
  x?: IAstProps['x'] = undefined;
  @Input()
  y?: IAstProps['y'] = undefined;
  @Input()
  transform?: IAstProps['transform'] = undefined;
  @Input()
  disabled?: IAstProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: IAstProps['touchSoundDisabled'] = undefined;
  @Input()
  delayPressIn?: IAstProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: IAstProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: IAstProps['delayLongPress'] = undefined;
  @Input()
  marker?: IAstProps['marker'] = undefined;
  @Input()
  markerStart?: IAstProps['markerStart'] = undefined;
  @Input()
  markerMid?: IAstProps['markerMid'] = undefined;
  @Input()
  markerEnd?: IAstProps['markerEnd'] = undefined;
  @Input()
  mask?: IAstProps['mask'] = undefined;
  @Input()
  filter?: IAstProps['filter'] = undefined;
  @Input()
  fontStyle?: IAstProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: IAstProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: IAstProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: IAstProps['fontStretch'] = undefined;
  @Input()
  fontSize?: IAstProps['fontSize'] = undefined;
  @Input()
  fontFamily?: IAstProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: IAstProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: IAstProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: IAstProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: IAstProps['wordSpacing'] = undefined;
  @Input()
  kerning?: IAstProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: IAstProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: IAstProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: IAstProps['fontVariationSettings'] = undefined;
  @Input()
  font?: IAstProps['font'] = undefined;
  @Input()
  opacity?: IAstProps['opacity'] = undefined;
  @Input()
  width?: IAstProps['width'] = undefined;
  @Input()
  height?: IAstProps['height'] = undefined;
  @Input()
  viewBox?: IAstProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: IAstProps['preserveAspectRatio'] = undefined;
  @Input()
  title?: IAstProps['title'] = undefined;
  @Input({
    required: true,
  })
  ast?: IAstProps['ast'] = undefined;
  @Input()
  onError?: IAstProps['onError'] = undefined;
  @Input()
  override?: IAstProps['override'] = undefined;
  @Input()
  onLoad?: IAstProps['onLoad'] = undefined;
  @Input()
  fallback?: IAstProps['fallback'] = undefined;
  protected readonly setup = setupSvgAst;
}
const err = console.error.bind(console);
function setupSvgXml(_inputs2: Signal<Partial<IXmlProps>>) {
  const _bound2 = computed(() => {
    const {
      onError: _onErrorProp,
      xml,
      override,
      fallback,
      ...props
    } = _inputs2();
    return {
      _onErrorProp,
      xml,
      override,
      fallback,
      props,
    };
  });
  const _onErrorProp = computed(() => _bound2()._onErrorProp);
  const xml = computed(() => PortedElement.required(_bound2().xml, 'xml'));
  const override = computed(() => _bound2().override);
  const fallback = computed(() => _bound2().fallback);
  const props = computed(() => _bound2().props);
  const onError = computed(() => {
    const _onErrorProp3 = _onErrorProp();
    return _onErrorProp3 === undefined ? err : _onErrorProp3;
  });
  const _useMemo = computed(() => {
    const [ast, failure] = (() => {
      const _xml = xml();
      try {
        return [_xml === null ? null : parse(_xml), null];
      } catch (error) {
        return [
          null,
          {
            error: error,
          },
        ];
      }
    })();
    return {
      ast: ast,
      failure: failure,
    };
  });
  runEffect(() => {
    const _failure = _useMemo().failure;
    if (_failure !== null) {
      const error = _failure.error;
      onError()(error);
    }
  }, [() => _useMemo().failure]);
  return {
    drawn0Value: computed(() =>
      shownValue(_useMemo().failure === null ? null : (fallback() ?? null)),
    ),
    drawn1Props: computed(() => {
      const _override = override();
      return {
        ast: _useMemo().ast,
        override: _override || {
          ...props(),
          onError: _onErrorProp(),
          xml: xml(),
          override: _override,
          fallback: fallback(),
        },
      };
    }),
    drawn1Shown: computed(() => !(_useMemo().failure !== null)),
  };
}
export
@Component({
  selector: 'SvgXml',
  standalone: true,
  imports: [DescriptorOutlet, NgTemplateOutlet, SvgAst],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@for (shown of scope.drawn0Value(); track shown.key) { @if (shown.node) { <symbiote-descriptor-outlet [node]="shown.node" /> } @else if (shown.template) { <ng-container [ngTemplateOutlet]="shown.template" /> } @else { {{ shown.text }} } }@if (scope.drawn1Shown()) { <SvgAst [ast]="scope.drawn1Props().ast" [forwardedProps]="scope.drawn1Props()"></SvgAst> }',
})
class SvgXml extends PortedElement<IXmlProps, ReturnType<typeof setupSvgXml>> {
  @Input()
  color?: IXmlProps['color'] = undefined;
  @Input()
  fill?: IXmlProps['fill'] = undefined;
  @Input()
  fillOpacity?: IXmlProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: IXmlProps['fillRule'] = undefined;
  @Input()
  stroke?: IXmlProps['stroke'] = undefined;
  @Input()
  strokeWidth?: IXmlProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: IXmlProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: IXmlProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: IXmlProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: IXmlProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: IXmlProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: IXmlProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: IXmlProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: IXmlProps['clipRule'] = undefined;
  @Input()
  clipPath?: IXmlProps['clipPath'] = undefined;
  @Input()
  translate?: IXmlProps['translate'] = undefined;
  @Input()
  translateX?: IXmlProps['translateX'] = undefined;
  @Input()
  translateY?: IXmlProps['translateY'] = undefined;
  @Input()
  origin?: IXmlProps['origin'] = undefined;
  @Input()
  originX?: IXmlProps['originX'] = undefined;
  @Input()
  originY?: IXmlProps['originY'] = undefined;
  @Input()
  scale?: IXmlProps['scale'] = undefined;
  @Input()
  scaleX?: IXmlProps['scaleX'] = undefined;
  @Input()
  scaleY?: IXmlProps['scaleY'] = undefined;
  @Input()
  skew?: IXmlProps['skew'] = undefined;
  @Input()
  skewX?: IXmlProps['skewX'] = undefined;
  @Input()
  skewY?: IXmlProps['skewY'] = undefined;
  @Input()
  rotation?: IXmlProps['rotation'] = undefined;
  @Input()
  x?: IXmlProps['x'] = undefined;
  @Input()
  y?: IXmlProps['y'] = undefined;
  @Input()
  transform?: IXmlProps['transform'] = undefined;
  @Input()
  disabled?: IXmlProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: IXmlProps['touchSoundDisabled'] = undefined;
  @Input()
  delayPressIn?: IXmlProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: IXmlProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: IXmlProps['delayLongPress'] = undefined;
  @Input()
  marker?: IXmlProps['marker'] = undefined;
  @Input()
  markerStart?: IXmlProps['markerStart'] = undefined;
  @Input()
  markerMid?: IXmlProps['markerMid'] = undefined;
  @Input()
  markerEnd?: IXmlProps['markerEnd'] = undefined;
  @Input()
  mask?: IXmlProps['mask'] = undefined;
  @Input()
  filter?: IXmlProps['filter'] = undefined;
  @Input()
  fontStyle?: IXmlProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: IXmlProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: IXmlProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: IXmlProps['fontStretch'] = undefined;
  @Input()
  fontSize?: IXmlProps['fontSize'] = undefined;
  @Input()
  fontFamily?: IXmlProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: IXmlProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: IXmlProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: IXmlProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: IXmlProps['wordSpacing'] = undefined;
  @Input()
  kerning?: IXmlProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: IXmlProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: IXmlProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: IXmlProps['fontVariationSettings'] = undefined;
  @Input()
  font?: IXmlProps['font'] = undefined;
  @Input()
  opacity?: IXmlProps['opacity'] = undefined;
  @Input()
  width?: IXmlProps['width'] = undefined;
  @Input()
  height?: IXmlProps['height'] = undefined;
  @Input()
  viewBox?: IXmlProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: IXmlProps['preserveAspectRatio'] = undefined;
  @Input()
  title?: IXmlProps['title'] = undefined;
  @Input({
    required: true,
  })
  xml?: IXmlProps['xml'] = undefined;
  @Input()
  onError?: IXmlProps['onError'] = undefined;
  @Input()
  override?: IXmlProps['override'] = undefined;
  @Input()
  onLoad?: IXmlProps['onLoad'] = undefined;
  @Input()
  fallback?: IXmlProps['fallback'] = undefined;
  protected readonly setup = setupSvgXml;
}
function setupSvgUri(_inputs3: Signal<Partial<IUriProps>>) {
  const _bound3 = computed(() => {
    const {
      onError: _onErrorProp2,
      uri,
      onLoad,
      fallback,
      ...props
    } = _inputs3();
    return {
      _onErrorProp2,
      uri,
      onLoad,
      fallback,
      props,
    };
  });
  const _onErrorProp2 = computed(() => _bound3()._onErrorProp2);
  const uri = computed(() => PortedElement.required(_bound3().uri, 'uri'));
  const onLoad = computed(() => _bound3().onLoad);
  const fallback = computed(() => _bound3().fallback);
  const props = computed(() => _bound3().props);
  const onError = computed(() => {
    const _onErrorProp4 = _onErrorProp2();
    return _onErrorProp4 === undefined ? err : _onErrorProp4;
  });
  const [xml, setXml] = createState<string | null>(null);
  const [isError, setIsError] = createState(false);
  runEffect(() => {
    const _uri = uri();
    if (!_uri) {
      setXml(null);
      return;
    }
    fetchText(_uri)
      .then(data => {
        setXml(data);
        if (isError()) setIsError(false);
        onLoad()?.();
      })
      .catch(e => {
        onError()(e);
        setIsError(true);
      });
  }, [() => onError(), () => uri(), () => onLoad()]);
  return {
    drawn0Value: computed(() =>
      shownValue(isError() ? (fallback() ?? null) : null),
    ),
    drawn1Props: computed(() => {
      const _fallback = fallback();
      return {
        xml: xml(),
        override: {
          ...props(),
          onError: _onErrorProp2(),
          uri: uri(),
          onLoad: onLoad(),
          fallback: _fallback,
        },
        fallback: _fallback,
      };
    }),
    drawn1Shown: computed(() => !isError()),
  };
}
export
@Component({
  selector: 'SvgUri',
  standalone: true,
  imports: [DescriptorOutlet, NgTemplateOutlet, SvgXml],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@for (shown of scope.drawn0Value(); track shown.key) { @if (shown.node) { <symbiote-descriptor-outlet [node]="shown.node" /> } @else if (shown.template) { <ng-container [ngTemplateOutlet]="shown.template" /> } @else { {{ shown.text }} } }@if (scope.drawn1Shown()) { <SvgXml [xml]="scope.drawn1Props().xml" [forwardedProps]="scope.drawn1Props()"></SvgXml> }',
})
class SvgUri extends PortedElement<IUriProps, ReturnType<typeof setupSvgUri>> {
  @Input()
  color?: IUriProps['color'] = undefined;
  @Input()
  fill?: IUriProps['fill'] = undefined;
  @Input()
  fillOpacity?: IUriProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: IUriProps['fillRule'] = undefined;
  @Input()
  stroke?: IUriProps['stroke'] = undefined;
  @Input()
  strokeWidth?: IUriProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: IUriProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: IUriProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: IUriProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: IUriProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: IUriProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: IUriProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: IUriProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: IUriProps['clipRule'] = undefined;
  @Input()
  clipPath?: IUriProps['clipPath'] = undefined;
  @Input()
  translate?: IUriProps['translate'] = undefined;
  @Input()
  translateX?: IUriProps['translateX'] = undefined;
  @Input()
  translateY?: IUriProps['translateY'] = undefined;
  @Input()
  origin?: IUriProps['origin'] = undefined;
  @Input()
  originX?: IUriProps['originX'] = undefined;
  @Input()
  originY?: IUriProps['originY'] = undefined;
  @Input()
  scale?: IUriProps['scale'] = undefined;
  @Input()
  scaleX?: IUriProps['scaleX'] = undefined;
  @Input()
  scaleY?: IUriProps['scaleY'] = undefined;
  @Input()
  skew?: IUriProps['skew'] = undefined;
  @Input()
  skewX?: IUriProps['skewX'] = undefined;
  @Input()
  skewY?: IUriProps['skewY'] = undefined;
  @Input()
  rotation?: IUriProps['rotation'] = undefined;
  @Input()
  x?: IUriProps['x'] = undefined;
  @Input()
  y?: IUriProps['y'] = undefined;
  @Input()
  transform?: IUriProps['transform'] = undefined;
  @Input()
  disabled?: IUriProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: IUriProps['touchSoundDisabled'] = undefined;
  @Input()
  delayPressIn?: IUriProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: IUriProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: IUriProps['delayLongPress'] = undefined;
  @Input()
  marker?: IUriProps['marker'] = undefined;
  @Input()
  markerStart?: IUriProps['markerStart'] = undefined;
  @Input()
  markerMid?: IUriProps['markerMid'] = undefined;
  @Input()
  markerEnd?: IUriProps['markerEnd'] = undefined;
  @Input()
  mask?: IUriProps['mask'] = undefined;
  @Input()
  filter?: IUriProps['filter'] = undefined;
  @Input()
  fontStyle?: IUriProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: IUriProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: IUriProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: IUriProps['fontStretch'] = undefined;
  @Input()
  fontSize?: IUriProps['fontSize'] = undefined;
  @Input()
  fontFamily?: IUriProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: IUriProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: IUriProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: IUriProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: IUriProps['wordSpacing'] = undefined;
  @Input()
  kerning?: IUriProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: IUriProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: IUriProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: IUriProps['fontVariationSettings'] = undefined;
  @Input()
  font?: IUriProps['font'] = undefined;
  @Input()
  opacity?: IUriProps['opacity'] = undefined;
  @Input()
  width?: IUriProps['width'] = undefined;
  @Input()
  height?: IUriProps['height'] = undefined;
  @Input()
  viewBox?: IUriProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: IUriProps['preserveAspectRatio'] = undefined;
  @Input()
  title?: IUriProps['title'] = undefined;
  @Input({
    required: true,
  })
  uri?: IUriProps['uri'] = undefined;
  @Input()
  onError?: IUriProps['onError'] = undefined;
  @Input()
  override?: IUriProps['override'] = undefined;
  @Input()
  onLoad?: IUriProps['onLoad'] = undefined;
  @Input()
  fallback?: IUriProps['fallback'] = undefined;
  protected readonly setup = setupSvgUri;
}
export class SvgFromXmlElement extends PortedComponent<IXmlProps, IXmlState> {
  override state = {
    ast: null,
  };
  override componentDidMount() {
    this.parse(this.props.xml);
  }
  override componentDidUpdate(prevProps: { xml: string | null }) {
    const { xml } = this.props;
    if (xml !== prevProps.xml) {
      this.parse(xml);
    }
  }
  parse(xml: string | null) {
    const { onError = err } = this.props;
    try {
      this.setState({
        ast: xml ? parse(xml) : null,
      });
    } catch (e) {
      const error = e as Error;
      onError({
        ...error,
        message: `[RNSVG] Couldn't parse SVG, reason: ${error.message}`,
      });
    }
  }
  render() {
    const {
      props,
      state: { ast },
    } = this;
    return this.drawn({
      type: SvgAst,
      props: {
        ast: ast,
        override: props.override || props,
      },
    });
  }
}
export
@Component({
  selector: 'SvgFromXml',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class SvgFromXml extends KeptComponent {
  @Input()
  color?: IXmlProps['color'] = undefined;
  @Input()
  fill?: IXmlProps['fill'] = undefined;
  @Input()
  fillOpacity?: IXmlProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: IXmlProps['fillRule'] = undefined;
  @Input()
  stroke?: IXmlProps['stroke'] = undefined;
  @Input()
  strokeWidth?: IXmlProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: IXmlProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: IXmlProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: IXmlProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: IXmlProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: IXmlProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: IXmlProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: IXmlProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: IXmlProps['clipRule'] = undefined;
  @Input()
  clipPath?: IXmlProps['clipPath'] = undefined;
  @Input()
  translate?: IXmlProps['translate'] = undefined;
  @Input()
  translateX?: IXmlProps['translateX'] = undefined;
  @Input()
  translateY?: IXmlProps['translateY'] = undefined;
  @Input()
  origin?: IXmlProps['origin'] = undefined;
  @Input()
  originX?: IXmlProps['originX'] = undefined;
  @Input()
  originY?: IXmlProps['originY'] = undefined;
  @Input()
  scale?: IXmlProps['scale'] = undefined;
  @Input()
  scaleX?: IXmlProps['scaleX'] = undefined;
  @Input()
  scaleY?: IXmlProps['scaleY'] = undefined;
  @Input()
  skew?: IXmlProps['skew'] = undefined;
  @Input()
  skewX?: IXmlProps['skewX'] = undefined;
  @Input()
  skewY?: IXmlProps['skewY'] = undefined;
  @Input()
  rotation?: IXmlProps['rotation'] = undefined;
  @Input()
  x?: IXmlProps['x'] = undefined;
  @Input()
  y?: IXmlProps['y'] = undefined;
  @Input()
  transform?: IXmlProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: IXmlProps['onStartShouldSetResponder'] = undefined;
  @Input()
  onStartShouldSetResponderCapture?: IXmlProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: IXmlProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: IXmlProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: IXmlProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: IXmlProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: IXmlProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: IXmlProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: IXmlProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: IXmlProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: IXmlProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: IXmlProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: IXmlProps['pointerEvents'] = undefined;
  @Input()
  disabled?: IXmlProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: IXmlProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: IXmlProps['onPress'] = undefined;
  @Input()
  onPressIn?: IXmlProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: IXmlProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: IXmlProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: IXmlProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: IXmlProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: IXmlProps['delayLongPress'] = undefined;
  @Input()
  id?: IXmlProps['id'] = undefined;
  @Input()
  marker?: IXmlProps['marker'] = undefined;
  @Input()
  markerStart?: IXmlProps['markerStart'] = undefined;
  @Input()
  markerMid?: IXmlProps['markerMid'] = undefined;
  @Input()
  markerEnd?: IXmlProps['markerEnd'] = undefined;
  @Input()
  mask?: IXmlProps['mask'] = undefined;
  @Input()
  filter?: IXmlProps['filter'] = undefined;
  @Input()
  onLayout?: IXmlProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: IXmlProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: IXmlProps['accessible'] = undefined;
  @Input()
  testID?: IXmlProps['testID'] = undefined;
  @Input()
  fontStyle?: IXmlProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: IXmlProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: IXmlProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: IXmlProps['fontStretch'] = undefined;
  @Input()
  fontSize?: IXmlProps['fontSize'] = undefined;
  @Input()
  fontFamily?: IXmlProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: IXmlProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: IXmlProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: IXmlProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: IXmlProps['wordSpacing'] = undefined;
  @Input()
  kerning?: IXmlProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: IXmlProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: IXmlProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: IXmlProps['fontVariationSettings'] = undefined;
  @Input()
  font?: IXmlProps['font'] = undefined;
  @Input()
  opacity?: IXmlProps['opacity'] = undefined;
  @Input()
  hitSlop?: IXmlProps['hitSlop'] = undefined;
  @Input()
  width?: IXmlProps['width'] = undefined;
  @Input()
  height?: IXmlProps['height'] = undefined;
  @Input()
  viewBox?: IXmlProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: IXmlProps['preserveAspectRatio'] = undefined;
  @Input()
  title?: IXmlProps['title'] = undefined;
  @Input()
  xml?: IXmlProps['xml'] = undefined;
  @Input()
  onError?: IXmlProps['onError'] = undefined;
  @Input()
  override?: IXmlProps['override'] = undefined;
  @Input()
  onLoad?: IXmlProps['onLoad'] = undefined;
  @Input()
  fallback?: IXmlProps['fallback'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = SvgFromXmlElement;
  override readonly Kept = SvgFromXml.Kept;
}
export class SvgFromUriElement extends PortedComponent<IUriProps, IUriState> {
  override state = {
    xml: null,
  };
  override componentDidMount() {
    this.fetch(this.props.uri);
  }
  override componentDidUpdate(prevProps: { uri: string | null }) {
    const { uri } = this.props;
    if (uri !== prevProps.uri) {
      this.fetch(uri);
    }
  }
  async fetch(uri: string | null) {
    try {
      this.setState({
        xml: uri ? await fetchText(uri) : null,
      });
    } catch (e) {
      console.error(e);
    }
  }
  render() {
    const {
      props,
      state: { xml },
    } = this;
    return this.drawn({
      type: SvgFromXml,
      props: {
        xml: xml,
        override: props,
        onError: props.onError,
      },
    });
  }
}
export
@Component({
  selector: 'SvgFromUri',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class SvgFromUri extends KeptComponent {
  @Input()
  color?: IUriProps['color'] = undefined;
  @Input()
  fill?: IUriProps['fill'] = undefined;
  @Input()
  fillOpacity?: IUriProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: IUriProps['fillRule'] = undefined;
  @Input()
  stroke?: IUriProps['stroke'] = undefined;
  @Input()
  strokeWidth?: IUriProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: IUriProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: IUriProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: IUriProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: IUriProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: IUriProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: IUriProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: IUriProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: IUriProps['clipRule'] = undefined;
  @Input()
  clipPath?: IUriProps['clipPath'] = undefined;
  @Input()
  translate?: IUriProps['translate'] = undefined;
  @Input()
  translateX?: IUriProps['translateX'] = undefined;
  @Input()
  translateY?: IUriProps['translateY'] = undefined;
  @Input()
  origin?: IUriProps['origin'] = undefined;
  @Input()
  originX?: IUriProps['originX'] = undefined;
  @Input()
  originY?: IUriProps['originY'] = undefined;
  @Input()
  scale?: IUriProps['scale'] = undefined;
  @Input()
  scaleX?: IUriProps['scaleX'] = undefined;
  @Input()
  scaleY?: IUriProps['scaleY'] = undefined;
  @Input()
  skew?: IUriProps['skew'] = undefined;
  @Input()
  skewX?: IUriProps['skewX'] = undefined;
  @Input()
  skewY?: IUriProps['skewY'] = undefined;
  @Input()
  rotation?: IUriProps['rotation'] = undefined;
  @Input()
  x?: IUriProps['x'] = undefined;
  @Input()
  y?: IUriProps['y'] = undefined;
  @Input()
  transform?: IUriProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: IUriProps['onStartShouldSetResponder'] = undefined;
  @Input()
  onStartShouldSetResponderCapture?: IUriProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: IUriProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: IUriProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: IUriProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: IUriProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: IUriProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: IUriProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: IUriProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: IUriProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: IUriProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: IUriProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: IUriProps['pointerEvents'] = undefined;
  @Input()
  disabled?: IUriProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: IUriProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: IUriProps['onPress'] = undefined;
  @Input()
  onPressIn?: IUriProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: IUriProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: IUriProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: IUriProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: IUriProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: IUriProps['delayLongPress'] = undefined;
  @Input()
  id?: IUriProps['id'] = undefined;
  @Input()
  marker?: IUriProps['marker'] = undefined;
  @Input()
  markerStart?: IUriProps['markerStart'] = undefined;
  @Input()
  markerMid?: IUriProps['markerMid'] = undefined;
  @Input()
  markerEnd?: IUriProps['markerEnd'] = undefined;
  @Input()
  mask?: IUriProps['mask'] = undefined;
  @Input()
  filter?: IUriProps['filter'] = undefined;
  @Input()
  onLayout?: IUriProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: IUriProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: IUriProps['accessible'] = undefined;
  @Input()
  testID?: IUriProps['testID'] = undefined;
  @Input()
  fontStyle?: IUriProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: IUriProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: IUriProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: IUriProps['fontStretch'] = undefined;
  @Input()
  fontSize?: IUriProps['fontSize'] = undefined;
  @Input()
  fontFamily?: IUriProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: IUriProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: IUriProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: IUriProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: IUriProps['wordSpacing'] = undefined;
  @Input()
  kerning?: IUriProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: IUriProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: IUriProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: IUriProps['fontVariationSettings'] = undefined;
  @Input()
  font?: IUriProps['font'] = undefined;
  @Input()
  opacity?: IUriProps['opacity'] = undefined;
  @Input()
  hitSlop?: IUriProps['hitSlop'] = undefined;
  @Input()
  width?: IUriProps['width'] = undefined;
  @Input()
  height?: IUriProps['height'] = undefined;
  @Input()
  viewBox?: IUriProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: IUriProps['preserveAspectRatio'] = undefined;
  @Input()
  title?: IUriProps['title'] = undefined;
  @Input()
  uri?: IUriProps['uri'] = undefined;
  @Input()
  onError?: IUriProps['onError'] = undefined;
  @Input()
  override?: IUriProps['override'] = undefined;
  @Input()
  onLoad?: IUriProps['onLoad'] = undefined;
  @Input()
  fallback?: IUriProps['fallback'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = SvgFromUriElement;
  override readonly Kept = SvgFromUri.Kept;
}
const upperCase = (_match: string, letter: string) => letter.toUpperCase();
export const camelCase = (phrase: string) =>
  phrase.replace(/[:-]([a-z])/g, upperCase);
export type IStyles = {
  [property: string]: string;
};
export function getStyle(string: string): IStyles {
  const style: IStyles = {};
  const declarations = string.split(';').filter(v => v.trim());
  const { length } = declarations;
  for (let i = 0; i < length; i++) {
    const declaration = declarations[i];
    if (declaration.length !== 0) {
      const split = declaration.split(':');
      const property = split[0];
      const value = split[1];
      style[camelCase(property.trim())] = value.trim();
    }
  }
  return style;
}
export function astToReact(
  value: IAST | string,
  index: number,
):
  | TemplateRef<unknown>
  | {
      type: string | object;
      props: object;
      children?: unknown;
    }
  | string {
  if (typeof value === 'object') {
    const { Tag, props, children } = value;
    if (props?.class) {
      props.className = props.class;
      delete props.class;
    }
    return drawData({
      type: Tag,
      props: {
        key: index,
        ...props,
      },
      children: (children as (IAST | string)[]).map(astToReact),
    });
  }
  return value;
}
function repeat(str: string, i: number) {
  let result = '';
  while (i--) {
    result += str;
  }
  return result;
}
const toSpaces = (tabs: string) => repeat('  ', tabs.length);
function locate(source: string, i: number) {
  const lines = source.split('\n');
  const nLines = lines.length;
  let column = i;
  let line = 0;
  for (; line < nLines; line++) {
    const { length } = lines[line];
    if (column >= length) {
      column -= length;
    } else {
      break;
    }
  }
  const before = source.slice(0, i).replace(/^\t+/, toSpaces);
  const beforeExec = /(^|\n).*$/.exec(before);
  const beforeLine = (beforeExec && beforeExec[0]) || '';
  const after = source.slice(i);
  const afterExec = /.*(\n|$)/.exec(after);
  const afterLine = afterExec && afterExec[0];
  const pad = repeat(' ', beforeLine.length);
  const snippet = `${beforeLine}${afterLine}\n${pad}^`;
  return {
    line,
    column,
    snippet,
  };
}
const validNameCharacters = /[a-zA-Z0-9:_-]/;
const commentStart = /<!--/;
const whitespace = /[\s\t\r\n]/;
const quotemarks = /['"]/;
export type IMiddleware = (ast: IXmlAST) => IXmlAST;
export function parse(source: string, middleware?: IMiddleware): IJsxAST | null {
  const length = source.length;
  function error(message: string) {
    const { line, column, snippet } = locate(source, i);
    throw new Error(
      `${message} (${line}:${column}). If this is valid SVG, it's probably a bug. Please raise an issue\n\n${snippet}`,
    );
  }
  function metadata() {
    while (
      i + 1 < length &&
      (source[i] !== '<' ||
        !(
          validNameCharacters.test(source[i + 1]) ||
          commentStart.test(source.slice(i, i + 4))
        ))
    ) {
      i++;
    }
    return neutral();
  }
    let children = null;
  function neutral() {
    let text = '';
    while (i < length && source[i] !== '<') {
      text += source[i];
      i += 1;
    }
    if (/\S/.test(text)) {
      children.push(text);
    }
    if (source[i] === '<') {
      return openingTag;
    }
    return neutral;
  }
  let currentElement: IXmlAST | null = null;
  let root: IXmlAST | undefined;
  const stack: IXmlAST[] = [];

  // Keep tree bookkeeping together while the tag reader handles XML syntax
  function attachElement(element: IXmlAST) {
    if (currentElement) {
      children.push(element);
    } else {
      root = element;
    }
  }
  function enterElement(element: IXmlAST) {
    currentElement = element;
    ({ children } = element);
    stack.push(element);
  }
  function openingTag() {
    const char = source[i];
    switch (char) {
      case '?':
        return neutral;
      case '!': {
        const start = i + 1;
        if (source.slice(start, i + 3) === '--') {
          return comment;
        }
        const end = i + 8;
        if (source.slice(start, end) === '[CDATA[') {
          return cdata;
        }
        if (/doctype/i.test(source.slice(start, end))) {
          return doctype;
        }
        break;
      }
      case '/':
        return closingTag;
    }
    const tag = getName() as keyof typeof tags;
    const props: {
      [prop: string]: IStyles | string | undefined;
    } = {};
    const element: IXmlAST = {
      tag,
      props,
      children: [],
      parent: currentElement,
      Tag: (tags[tag] || missingTag) as ITag,
    };
    attachElement(element);
    parseAttributes(props);
    const { style } = props;
    if (typeof style === 'string') {
      element.styles = style;
      props.style = getStyle(style);
    }
    let selfClosing = false;
    if (source[i] === '/') {
      i += 1;
      selfClosing = true;
    }
    if (source[i] !== '>') {
      error('Expected >');
    }
    if (!selfClosing) {
      enterElement(element);
    }
    return neutral;
  }
  function comment() {
    const index = source.indexOf('-->', i);
    if (!~index) {
      error('expected -->');
    }
    i = index + 2;
    return neutral;
  }
  function cdata() {
    const index = source.indexOf(']]>', i);
    if (!~index) {
      error('expected ]]>');
    }
    children.push(source.slice(i + 7, index));
    i = index + 2;
    return neutral;
  }
  function doctype() {
    const index = source.indexOf('>', i);
    if (index === -1) {
      error('expected >');
    }
    i = index;
    return neutral;
  }
  function closingTag() {
    const tag = getName();
    if (!tag) {
      error('Expected tag name');
    }
    if (currentElement && tag !== currentElement.tag) {
      error(
        `Expected closing tag </${tag}> to match opening tag <${currentElement.tag}>`,
      );
    }
    allowSpaces();
    if (source[i] !== '>') {
      error('Expected >');
    }
    stack.pop();
    currentElement = stack[stack.length - 1];
    if (currentElement) {
      ({ children } = currentElement);
    }
    return neutral;
  }
  function getName() {
    let name = '';
    while (i < length && validNameCharacters.test(source[i])) {
      name += source[i];
      i += 1;
    }
    return name;
  }
  function parseAttributes(props: {
    [x: string]: IStyles | string | number | boolean | undefined;
    style?: string | IStyles | undefined;
  }) {
    while (i < length) {
      if (!whitespace.test(source[i])) {
        return;
      }
      allowSpaces();
      const name = getName();
      if (!name) {
        return;
      }
      let value: boolean | number | string = true;
      allowSpaces();
      if (source[i] === '=') {
        i += 1;
        allowSpaces();
        value = getAttributeValue();
        if (name !== 'id' && !isNaN(+value) && value.trim() !== '') {
          value = +value;
        }
      }
      props[camelCase(name)] = value;
    }
  }
  function getAttributeValue(): string {
    return quotemarks.test(source[i])
      ? getQuotedAttributeValue()
      : getUnquotedAttributeValue();
  }
  function getUnquotedAttributeValue() {
    let value = '';
    do {
      const char = source[i];
      if (char === ' ' || char === '>' || char === '/') {
        return value;
      }
      value += char;
      i += 1;
    } while (i < length);
    return value;
  }
  function getQuotedAttributeValue() {
    const quotemark = source[i++];
    let value = '';
    let escaped = false;
    while (i < length) {
      const char = source[i++];
      if (char === quotemark && !escaped) {
        return value;
      }
      if (char === '\\' && !escaped) {
        escaped = true;
      }
      value += escaped ? `\\${char}` : char;
      escaped = false;
    }
    return value;
  }
  function allowSpaces() {
    while (i < length && whitespace.test(source[i])) {
      i += 1;
    }
  }
  let i = 0;
    let state = metadata;
  while (i < length) {
    if (!state) {
      error('Unexpected character');
    }
    state = state();
    i += 1;
  }
  if (state !== neutral) {
    error('Unexpected end of input');
  }
  if (root) {
    const xml: IXmlAST = (middleware ? middleware(root) : root) || root;
    const ast: (
      | TemplateRef<unknown>
      | {
          type: string | object;
          props: object;
          children?: unknown;
        }
      | string
    )[] = xml.children.map(astToReact);
    const jsx: IJsxAST = xml as IJsxAST;
    jsx.children = ast;
    return jsx;
  }
  return null;
}
export { tags };

export type { IAST as AST };

export type { IXmlAST as XmlAST };

export type { IJsxAST as JsxAST };

export type { IAdditionalProps as AdditionalProps };

export type { IUriProps as UriProps };

export type { IUriState as UriState };

export type { IXmlProps as XmlProps };

export type { IXmlState as XmlState };

export type { IAstProps as AstProps };

export type { IStyles as Styles };

export type { IMiddleware as Middleware };
