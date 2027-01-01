import { KeptComponent } from './kept-component';
import { PortedComponent } from './ported-component';
import { PortedElement } from './ported-element';
import { createState } from './create-state';
import { drawData } from './ported-component';
import { runEffect } from './effect';
import { shownValue } from './drawn-descriptor';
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
import { fetchText } from './utils/fetchData';
import type { SvgProps } from './elements/Svg';
import { tags } from './xmlTags';
function missingTag() {
  return null;
}
type Tag = import('@angular/core').Type<
  Partial<ComponentProps<(typeof tags)[keyof typeof tags]>>
>;
export interface AST {
  tag: string;
  style?: Styles;
  styles?: string;
  priority?: Map<string, boolean | undefined>;
  parent: AST | null;
  children:
    | (AST | string)[]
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
    [prop: string]: Styles | string | undefined;
  };
  Tag: Tag;
}
export interface XmlAST extends AST {
  children: (XmlAST | string)[];
  parent: XmlAST | null;
}
export interface JsxAST extends AST {
  children: (
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      }
    | string
  )[];
}
export type AdditionalProps = {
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
export type UriProps = SvgProps & {
  uri: string | null;
} & AdditionalProps;
export type UriState = {
  xml: string | null;
};
export type XmlProps = SvgProps & {
  xml: string | null;
} & AdditionalProps;
export type XmlState = {
  ast: JsxAST | null;
};
export type AstProps = SvgProps & {
  ast: JsxAST | null;
} & AdditionalProps;
function setupSvgAst(_inputs: Signal<Partial<AstProps>>) {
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
class SvgAst extends PortedElement<AstProps, ReturnType<typeof setupSvgAst>> {
  @Input()
  color?: AstProps['color'] = undefined;
  @Input()
  fill?: AstProps['fill'] = undefined;
  @Input()
  fillOpacity?: AstProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: AstProps['fillRule'] = undefined;
  @Input()
  stroke?: AstProps['stroke'] = undefined;
  @Input()
  strokeWidth?: AstProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: AstProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: AstProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: AstProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: AstProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: AstProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: AstProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: AstProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: AstProps['clipRule'] = undefined;
  @Input()
  clipPath?: AstProps['clipPath'] = undefined;
  @Input()
  translate?: AstProps['translate'] = undefined;
  @Input()
  translateX?: AstProps['translateX'] = undefined;
  @Input()
  translateY?: AstProps['translateY'] = undefined;
  @Input()
  origin?: AstProps['origin'] = undefined;
  @Input()
  originX?: AstProps['originX'] = undefined;
  @Input()
  originY?: AstProps['originY'] = undefined;
  @Input()
  scale?: AstProps['scale'] = undefined;
  @Input()
  scaleX?: AstProps['scaleX'] = undefined;
  @Input()
  scaleY?: AstProps['scaleY'] = undefined;
  @Input()
  skew?: AstProps['skew'] = undefined;
  @Input()
  skewX?: AstProps['skewX'] = undefined;
  @Input()
  skewY?: AstProps['skewY'] = undefined;
  @Input()
  rotation?: AstProps['rotation'] = undefined;
  @Input()
  x?: AstProps['x'] = undefined;
  @Input()
  y?: AstProps['y'] = undefined;
  @Input()
  transform?: AstProps['transform'] = undefined;
  @Input()
  disabled?: AstProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: AstProps['touchSoundDisabled'] = undefined;
  @Input()
  delayPressIn?: AstProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: AstProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: AstProps['delayLongPress'] = undefined;
  @Input()
  marker?: AstProps['marker'] = undefined;
  @Input()
  markerStart?: AstProps['markerStart'] = undefined;
  @Input()
  markerMid?: AstProps['markerMid'] = undefined;
  @Input()
  markerEnd?: AstProps['markerEnd'] = undefined;
  @Input()
  mask?: AstProps['mask'] = undefined;
  @Input()
  filter?: AstProps['filter'] = undefined;
  @Input()
  fontStyle?: AstProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: AstProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: AstProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: AstProps['fontStretch'] = undefined;
  @Input()
  fontSize?: AstProps['fontSize'] = undefined;
  @Input()
  fontFamily?: AstProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: AstProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: AstProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: AstProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: AstProps['wordSpacing'] = undefined;
  @Input()
  kerning?: AstProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: AstProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: AstProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: AstProps['fontVariationSettings'] = undefined;
  @Input()
  font?: AstProps['font'] = undefined;
  @Input()
  opacity?: AstProps['opacity'] = undefined;
  @Input()
  width?: AstProps['width'] = undefined;
  @Input()
  height?: AstProps['height'] = undefined;
  @Input()
  viewBox?: AstProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: AstProps['preserveAspectRatio'] = undefined;
  @Input()
  title?: AstProps['title'] = undefined;
  @Input({
    required: true,
  })
  ast?: AstProps['ast'] = undefined;
  @Input()
  onError?: AstProps['onError'] = undefined;
  @Input()
  override?: AstProps['override'] = undefined;
  @Input()
  onLoad?: AstProps['onLoad'] = undefined;
  @Input()
  fallback?: AstProps['fallback'] = undefined;
  protected readonly setup = setupSvgAst;
}
const err = console.error.bind(console);
function setupSvgXml(_inputs2: Signal<Partial<XmlProps>>) {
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
        return [_xml !== null ? parse(_xml) : null, null];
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
      shownValue(_useMemo().failure !== null ? (fallback() ?? null) : null),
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
class SvgXml extends PortedElement<XmlProps, ReturnType<typeof setupSvgXml>> {
  @Input()
  color?: XmlProps['color'] = undefined;
  @Input()
  fill?: XmlProps['fill'] = undefined;
  @Input()
  fillOpacity?: XmlProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: XmlProps['fillRule'] = undefined;
  @Input()
  stroke?: XmlProps['stroke'] = undefined;
  @Input()
  strokeWidth?: XmlProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: XmlProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: XmlProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: XmlProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: XmlProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: XmlProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: XmlProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: XmlProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: XmlProps['clipRule'] = undefined;
  @Input()
  clipPath?: XmlProps['clipPath'] = undefined;
  @Input()
  translate?: XmlProps['translate'] = undefined;
  @Input()
  translateX?: XmlProps['translateX'] = undefined;
  @Input()
  translateY?: XmlProps['translateY'] = undefined;
  @Input()
  origin?: XmlProps['origin'] = undefined;
  @Input()
  originX?: XmlProps['originX'] = undefined;
  @Input()
  originY?: XmlProps['originY'] = undefined;
  @Input()
  scale?: XmlProps['scale'] = undefined;
  @Input()
  scaleX?: XmlProps['scaleX'] = undefined;
  @Input()
  scaleY?: XmlProps['scaleY'] = undefined;
  @Input()
  skew?: XmlProps['skew'] = undefined;
  @Input()
  skewX?: XmlProps['skewX'] = undefined;
  @Input()
  skewY?: XmlProps['skewY'] = undefined;
  @Input()
  rotation?: XmlProps['rotation'] = undefined;
  @Input()
  x?: XmlProps['x'] = undefined;
  @Input()
  y?: XmlProps['y'] = undefined;
  @Input()
  transform?: XmlProps['transform'] = undefined;
  @Input()
  disabled?: XmlProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: XmlProps['touchSoundDisabled'] = undefined;
  @Input()
  delayPressIn?: XmlProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: XmlProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: XmlProps['delayLongPress'] = undefined;
  @Input()
  marker?: XmlProps['marker'] = undefined;
  @Input()
  markerStart?: XmlProps['markerStart'] = undefined;
  @Input()
  markerMid?: XmlProps['markerMid'] = undefined;
  @Input()
  markerEnd?: XmlProps['markerEnd'] = undefined;
  @Input()
  mask?: XmlProps['mask'] = undefined;
  @Input()
  filter?: XmlProps['filter'] = undefined;
  @Input()
  fontStyle?: XmlProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: XmlProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: XmlProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: XmlProps['fontStretch'] = undefined;
  @Input()
  fontSize?: XmlProps['fontSize'] = undefined;
  @Input()
  fontFamily?: XmlProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: XmlProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: XmlProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: XmlProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: XmlProps['wordSpacing'] = undefined;
  @Input()
  kerning?: XmlProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: XmlProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: XmlProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: XmlProps['fontVariationSettings'] = undefined;
  @Input()
  font?: XmlProps['font'] = undefined;
  @Input()
  opacity?: XmlProps['opacity'] = undefined;
  @Input()
  width?: XmlProps['width'] = undefined;
  @Input()
  height?: XmlProps['height'] = undefined;
  @Input()
  viewBox?: XmlProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: XmlProps['preserveAspectRatio'] = undefined;
  @Input()
  title?: XmlProps['title'] = undefined;
  @Input({
    required: true,
  })
  xml?: XmlProps['xml'] = undefined;
  @Input()
  onError?: XmlProps['onError'] = undefined;
  @Input()
  override?: XmlProps['override'] = undefined;
  @Input()
  onLoad?: XmlProps['onLoad'] = undefined;
  @Input()
  fallback?: XmlProps['fallback'] = undefined;
  protected readonly setup = setupSvgXml;
}
function setupSvgUri(_inputs3: Signal<Partial<UriProps>>) {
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
    _uri
      ? fetchText(_uri)
          .then(data => {
            setXml(data);
            isError() && setIsError(false);
            onLoad()?.();
          })
          .catch(e => {
            onError()(e);
            setIsError(true);
          })
      : setXml(null);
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
class SvgUri extends PortedElement<UriProps, ReturnType<typeof setupSvgUri>> {
  @Input()
  color?: UriProps['color'] = undefined;
  @Input()
  fill?: UriProps['fill'] = undefined;
  @Input()
  fillOpacity?: UriProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: UriProps['fillRule'] = undefined;
  @Input()
  stroke?: UriProps['stroke'] = undefined;
  @Input()
  strokeWidth?: UriProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: UriProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: UriProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: UriProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: UriProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: UriProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: UriProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: UriProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: UriProps['clipRule'] = undefined;
  @Input()
  clipPath?: UriProps['clipPath'] = undefined;
  @Input()
  translate?: UriProps['translate'] = undefined;
  @Input()
  translateX?: UriProps['translateX'] = undefined;
  @Input()
  translateY?: UriProps['translateY'] = undefined;
  @Input()
  origin?: UriProps['origin'] = undefined;
  @Input()
  originX?: UriProps['originX'] = undefined;
  @Input()
  originY?: UriProps['originY'] = undefined;
  @Input()
  scale?: UriProps['scale'] = undefined;
  @Input()
  scaleX?: UriProps['scaleX'] = undefined;
  @Input()
  scaleY?: UriProps['scaleY'] = undefined;
  @Input()
  skew?: UriProps['skew'] = undefined;
  @Input()
  skewX?: UriProps['skewX'] = undefined;
  @Input()
  skewY?: UriProps['skewY'] = undefined;
  @Input()
  rotation?: UriProps['rotation'] = undefined;
  @Input()
  x?: UriProps['x'] = undefined;
  @Input()
  y?: UriProps['y'] = undefined;
  @Input()
  transform?: UriProps['transform'] = undefined;
  @Input()
  disabled?: UriProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: UriProps['touchSoundDisabled'] = undefined;
  @Input()
  delayPressIn?: UriProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: UriProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: UriProps['delayLongPress'] = undefined;
  @Input()
  marker?: UriProps['marker'] = undefined;
  @Input()
  markerStart?: UriProps['markerStart'] = undefined;
  @Input()
  markerMid?: UriProps['markerMid'] = undefined;
  @Input()
  markerEnd?: UriProps['markerEnd'] = undefined;
  @Input()
  mask?: UriProps['mask'] = undefined;
  @Input()
  filter?: UriProps['filter'] = undefined;
  @Input()
  fontStyle?: UriProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: UriProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: UriProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: UriProps['fontStretch'] = undefined;
  @Input()
  fontSize?: UriProps['fontSize'] = undefined;
  @Input()
  fontFamily?: UriProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: UriProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: UriProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: UriProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: UriProps['wordSpacing'] = undefined;
  @Input()
  kerning?: UriProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: UriProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: UriProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: UriProps['fontVariationSettings'] = undefined;
  @Input()
  font?: UriProps['font'] = undefined;
  @Input()
  opacity?: UriProps['opacity'] = undefined;
  @Input()
  width?: UriProps['width'] = undefined;
  @Input()
  height?: UriProps['height'] = undefined;
  @Input()
  viewBox?: UriProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: UriProps['preserveAspectRatio'] = undefined;
  @Input()
  title?: UriProps['title'] = undefined;
  @Input({
    required: true,
  })
  uri?: UriProps['uri'] = undefined;
  @Input()
  onError?: UriProps['onError'] = undefined;
  @Input()
  override?: UriProps['override'] = undefined;
  @Input()
  onLoad?: UriProps['onLoad'] = undefined;
  @Input()
  fallback?: UriProps['fallback'] = undefined;
  protected readonly setup = setupSvgUri;
}
export class SvgFromXmlElement extends PortedComponent<XmlProps, XmlState> {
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
  color?: XmlProps['color'] = undefined;
  @Input()
  fill?: XmlProps['fill'] = undefined;
  @Input()
  fillOpacity?: XmlProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: XmlProps['fillRule'] = undefined;
  @Input()
  stroke?: XmlProps['stroke'] = undefined;
  @Input()
  strokeWidth?: XmlProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: XmlProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: XmlProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: XmlProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: XmlProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: XmlProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: XmlProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: XmlProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: XmlProps['clipRule'] = undefined;
  @Input()
  clipPath?: XmlProps['clipPath'] = undefined;
  @Input()
  translate?: XmlProps['translate'] = undefined;
  @Input()
  translateX?: XmlProps['translateX'] = undefined;
  @Input()
  translateY?: XmlProps['translateY'] = undefined;
  @Input()
  origin?: XmlProps['origin'] = undefined;
  @Input()
  originX?: XmlProps['originX'] = undefined;
  @Input()
  originY?: XmlProps['originY'] = undefined;
  @Input()
  scale?: XmlProps['scale'] = undefined;
  @Input()
  scaleX?: XmlProps['scaleX'] = undefined;
  @Input()
  scaleY?: XmlProps['scaleY'] = undefined;
  @Input()
  skew?: XmlProps['skew'] = undefined;
  @Input()
  skewX?: XmlProps['skewX'] = undefined;
  @Input()
  skewY?: XmlProps['skewY'] = undefined;
  @Input()
  rotation?: XmlProps['rotation'] = undefined;
  @Input()
  x?: XmlProps['x'] = undefined;
  @Input()
  y?: XmlProps['y'] = undefined;
  @Input()
  transform?: XmlProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: XmlProps['onStartShouldSetResponder'] = undefined;
  @Input()
  onStartShouldSetResponderCapture?: XmlProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: XmlProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: XmlProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: XmlProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: XmlProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: XmlProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: XmlProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: XmlProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: XmlProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: XmlProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: XmlProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: XmlProps['pointerEvents'] = undefined;
  @Input()
  disabled?: XmlProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: XmlProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: XmlProps['onPress'] = undefined;
  @Input()
  onPressIn?: XmlProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: XmlProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: XmlProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: XmlProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: XmlProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: XmlProps['delayLongPress'] = undefined;
  @Input()
  id?: XmlProps['id'] = undefined;
  @Input()
  marker?: XmlProps['marker'] = undefined;
  @Input()
  markerStart?: XmlProps['markerStart'] = undefined;
  @Input()
  markerMid?: XmlProps['markerMid'] = undefined;
  @Input()
  markerEnd?: XmlProps['markerEnd'] = undefined;
  @Input()
  mask?: XmlProps['mask'] = undefined;
  @Input()
  filter?: XmlProps['filter'] = undefined;
  @Input()
  onLayout?: XmlProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: XmlProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: XmlProps['accessible'] = undefined;
  @Input()
  testID?: XmlProps['testID'] = undefined;
  @Input()
  fontStyle?: XmlProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: XmlProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: XmlProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: XmlProps['fontStretch'] = undefined;
  @Input()
  fontSize?: XmlProps['fontSize'] = undefined;
  @Input()
  fontFamily?: XmlProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: XmlProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: XmlProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: XmlProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: XmlProps['wordSpacing'] = undefined;
  @Input()
  kerning?: XmlProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: XmlProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: XmlProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: XmlProps['fontVariationSettings'] = undefined;
  @Input()
  font?: XmlProps['font'] = undefined;
  @Input()
  opacity?: XmlProps['opacity'] = undefined;
  @Input()
  hitSlop?: XmlProps['hitSlop'] = undefined;
  @Input()
  width?: XmlProps['width'] = undefined;
  @Input()
  height?: XmlProps['height'] = undefined;
  @Input()
  viewBox?: XmlProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: XmlProps['preserveAspectRatio'] = undefined;
  @Input()
  title?: XmlProps['title'] = undefined;
  @Input()
  xml?: XmlProps['xml'] = undefined;
  @Input()
  onError?: XmlProps['onError'] = undefined;
  @Input()
  override?: XmlProps['override'] = undefined;
  @Input()
  onLoad?: XmlProps['onLoad'] = undefined;
  @Input()
  fallback?: XmlProps['fallback'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = SvgFromXmlElement;
  override readonly Kept = SvgFromXml.Kept;
}
export class SvgFromUriElement extends PortedComponent<UriProps, UriState> {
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
  color?: UriProps['color'] = undefined;
  @Input()
  fill?: UriProps['fill'] = undefined;
  @Input()
  fillOpacity?: UriProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: UriProps['fillRule'] = undefined;
  @Input()
  stroke?: UriProps['stroke'] = undefined;
  @Input()
  strokeWidth?: UriProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: UriProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: UriProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: UriProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: UriProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: UriProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: UriProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: UriProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: UriProps['clipRule'] = undefined;
  @Input()
  clipPath?: UriProps['clipPath'] = undefined;
  @Input()
  translate?: UriProps['translate'] = undefined;
  @Input()
  translateX?: UriProps['translateX'] = undefined;
  @Input()
  translateY?: UriProps['translateY'] = undefined;
  @Input()
  origin?: UriProps['origin'] = undefined;
  @Input()
  originX?: UriProps['originX'] = undefined;
  @Input()
  originY?: UriProps['originY'] = undefined;
  @Input()
  scale?: UriProps['scale'] = undefined;
  @Input()
  scaleX?: UriProps['scaleX'] = undefined;
  @Input()
  scaleY?: UriProps['scaleY'] = undefined;
  @Input()
  skew?: UriProps['skew'] = undefined;
  @Input()
  skewX?: UriProps['skewX'] = undefined;
  @Input()
  skewY?: UriProps['skewY'] = undefined;
  @Input()
  rotation?: UriProps['rotation'] = undefined;
  @Input()
  x?: UriProps['x'] = undefined;
  @Input()
  y?: UriProps['y'] = undefined;
  @Input()
  transform?: UriProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: UriProps['onStartShouldSetResponder'] = undefined;
  @Input()
  onStartShouldSetResponderCapture?: UriProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: UriProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: UriProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: UriProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: UriProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: UriProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: UriProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: UriProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: UriProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: UriProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: UriProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: UriProps['pointerEvents'] = undefined;
  @Input()
  disabled?: UriProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: UriProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: UriProps['onPress'] = undefined;
  @Input()
  onPressIn?: UriProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: UriProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: UriProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: UriProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: UriProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: UriProps['delayLongPress'] = undefined;
  @Input()
  id?: UriProps['id'] = undefined;
  @Input()
  marker?: UriProps['marker'] = undefined;
  @Input()
  markerStart?: UriProps['markerStart'] = undefined;
  @Input()
  markerMid?: UriProps['markerMid'] = undefined;
  @Input()
  markerEnd?: UriProps['markerEnd'] = undefined;
  @Input()
  mask?: UriProps['mask'] = undefined;
  @Input()
  filter?: UriProps['filter'] = undefined;
  @Input()
  onLayout?: UriProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: UriProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: UriProps['accessible'] = undefined;
  @Input()
  testID?: UriProps['testID'] = undefined;
  @Input()
  fontStyle?: UriProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: UriProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: UriProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: UriProps['fontStretch'] = undefined;
  @Input()
  fontSize?: UriProps['fontSize'] = undefined;
  @Input()
  fontFamily?: UriProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: UriProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: UriProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: UriProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: UriProps['wordSpacing'] = undefined;
  @Input()
  kerning?: UriProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: UriProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: UriProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: UriProps['fontVariationSettings'] = undefined;
  @Input()
  font?: UriProps['font'] = undefined;
  @Input()
  opacity?: UriProps['opacity'] = undefined;
  @Input()
  hitSlop?: UriProps['hitSlop'] = undefined;
  @Input()
  width?: UriProps['width'] = undefined;
  @Input()
  height?: UriProps['height'] = undefined;
  @Input()
  viewBox?: UriProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: UriProps['preserveAspectRatio'] = undefined;
  @Input()
  title?: UriProps['title'] = undefined;
  @Input()
  uri?: UriProps['uri'] = undefined;
  @Input()
  onError?: UriProps['onError'] = undefined;
  @Input()
  override?: UriProps['override'] = undefined;
  @Input()
  onLoad?: UriProps['onLoad'] = undefined;
  @Input()
  fallback?: UriProps['fallback'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = SvgFromUriElement;
  override readonly Kept = SvgFromUri.Kept;
}
const upperCase = (_match: string, letter: string) => letter.toUpperCase();
export const camelCase = (phrase: string) =>
  phrase.replace(/[:-]([a-z])/g, upperCase);
export type Styles = {
  [property: string]: string;
};
export function getStyle(string: string): Styles {
  const style: Styles = {};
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
  value: AST | string,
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
      children: (children as (AST | string)[]).map(astToReact),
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
export type Middleware = (ast: XmlAST) => XmlAST;
export function parse(source: string, middleware?: Middleware): JsxAST | null {
  const length = source.length;
  let currentElement: XmlAST | null = null;
  let state = metadata;
  let children = null;
  let root: XmlAST | undefined;
  const stack: XmlAST[] = [];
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
  function neutral() {
    let text = '';
    let char;
    while (i < length && (char = source[i]) !== '<') {
      text += char;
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
  function openingTag() {
    const char = source[i];
    if (char === '?') {
      return neutral;
    }
    if (char === '!') {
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
    }
    if (char === '/') {
      return closingTag;
    }
    const tag = getName() as keyof typeof tags;
    const props: {
      [prop: string]: Styles | string | undefined;
    } = {};
    const element: XmlAST = {
      tag,
      props,
      children: [],
      parent: currentElement,
      Tag: (tags[tag] || missingTag) as Tag,
    };
    if (currentElement) {
      children.push(element);
    } else {
      root = element;
    }
    getAttributes(props);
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
      currentElement = element;
      ({ children } = element);
      stack.push(element);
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
    let char;
    while (i < length && validNameCharacters.test((char = source[i]))) {
      name += char;
      i += 1;
    }
    return name;
  }
  function getAttributes(props: {
    [x: string]: Styles | string | number | boolean | undefined;
    style?: string | Styles | undefined;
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
    const xml: XmlAST = (middleware ? middleware(root) : root) || root;
    const ast: (
      | TemplateRef<unknown>
      | {
          type: string | object;
          props: object;
          children?: unknown;
        }
      | string
    )[] = xml.children.map(astToReact);
    const jsx: JsxAST = xml as JsxAST;
    jsx.children = ast;
    return jsx;
  }
  return null;
}
export { tags };
