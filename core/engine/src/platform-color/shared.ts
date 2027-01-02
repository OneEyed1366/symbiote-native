// Opaque colors native resolves, built per platform: iOS reads `semantic` and `dynamic`
// (`PlatformColorParser.mm`), Android only `resource_paths` (`ColorPropConverter`)
// The C++ seam forwards the object as it is

// A light, dark or contrast branch takes any color the processor understands
export type IDynamicColorIOSTuple = {
  light: IColorValue;
  dark: IColorValue;
  highContrastLight?: IColorValue;
  highContrastDark?: IColorValue;
};

// An opaque color the native side resolves, exactly one branch is set per value
// `semantic` names iOS colors, `resource_paths` Android resources, `dynamic` an appearance tuple
export type IOpaqueColorValue = {
  readonly semantic?: readonly string[];
  readonly resource_paths?: readonly string[];
  readonly dynamic?: {
    readonly light: IColorValue;
    readonly dark: IColorValue;
    readonly highContrastLight?: IColorValue;
    readonly highContrastDark?: IColorValue;
  };
};

// What a color prop accepts: a CSS string, a platform int or an opaque color
// A number is the author's literal (`0xff0000ff`), so it still needs the 0xaarrggbb rotation
export type IColorValue = string | number | IOpaqueColorValue;

// The opaque objects above, which the color seam routes through the processor like CSS strings
export function isOpaqueColorValue(value: unknown): value is IOpaqueColorValue {
  return (
    typeof value === 'object' &&
    value !== null &&
    ('semantic' in value || 'dynamic' in value || 'resource_paths' in value)
  );
}

// What the processor hands back: `undefined` for a rejected color, the input when none is wired
export type IProcessedColorValue = IColorValue | undefined;

// Fabric drops CSS-string colors, so a color reaches it as a platform int
// The processor is injected, since the conversion is RN-specific and shared stays free of it
let colorProcessor: (value: IColorValue) => IProcessedColorValue = value =>
  value;

export function setColorProcessor(
  process: (value: IColorValue) => IProcessedColorValue,
): void {
  colorProcessor = process;
}

// Mirror of RN's `processColor`, running a color through the injected processor
export function processColor(color?: IColorValue | null): IProcessedColorValue {
  return color == null ? undefined : colorProcessor(color);
}

// A color the processor must convert before Fabric, `undefined` is left alone
// A number is the author's literal (the CSS parser emits hex strings), so it needs rotating too
export function isProcessableColor(value: unknown): value is IColorValue {
  return (
    typeof value === 'string' ||
    typeof value === 'number' ||
    isOpaqueColorValue(value)
  );
}
