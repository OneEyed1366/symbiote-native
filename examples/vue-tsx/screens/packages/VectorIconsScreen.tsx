import { defineComponent, h, ref } from 'vue';
import { createIconSet } from '@symbiote-native/vector-icons/vue';
import { ActionButton } from '../../components/ActionButton';
import { LINE_COLOR, NAV_LINE } from '../../navigation-lines';
import { ROUTE_NAME } from '../../routes';
import { PackageCardHeader, renderPackagePanel } from './PackagePanel';

const HIGHLIGHT = LINE_COLOR[NAV_LINE.Styling];
const ROUTING = LINE_COLOR[NAV_LINE.Routing];

const ICON_GLYPHS = { star: 9_733, heart: 9_829 } as const;
const Icon = createIconSet(ICON_GLYPHS, 'Helvetica', 'Helvetica.ttf');

type IGlyphSpec = {
  name: keyof typeof ICON_GLYPHS;
  pill: string;
  codepoint: string;
  color: string;
  size: number;
};

const STAR_SPEC: IGlyphSpec = {
  name: 'star',
  pill: 'STAR',
  codepoint: 'U+2605',
  color: HIGHLIGHT,
  size: 56,
};

const HEART_SPEC: IGlyphSpec = {
  name: 'heart',
  pill: 'HEART',
  codepoint: 'U+2665',
  color: ROUTING,
  size: 84,
};

function renderGlyphMeta(spec: IGlyphSpec) {
  return (
    <view class="pkg-meta-row">
      <view class="pkg-meta-cell">
        <text class="pkg-eyebrow">NAME</text>
        <text class="pkg-metric-value-sm">{spec.name}</text>
      </view>
      <view class="pkg-meta-cell">
        <text class="pkg-eyebrow">CODEPOINT</text>
        <text class="pkg-metric-value-sm">{spec.codepoint}</text>
      </view>
      <view class="pkg-meta-cell">
        <text class="pkg-eyebrow">SIZE</text>
        <text class="pkg-metric-value-sm">{`${spec.size} pt`}</text>
      </view>
    </view>
  );
}

export const VectorIconsScreen = defineComponent(() => {
  const isHeart = ref(false);
  const onSwap = () => {
    isHeart.value = !isHeart.value;
  };

  return () => {
    const spec = isHeart.value ? HEART_SPEC : STAR_SPEC;
    return renderPackagePanel({
      route: ROUTE_NAME.VectorIcons,
      title: 'Vector Icons',
      body: 'Switch between a star and a heart glyph rendered from a custom icon set.',
      content: (
        <>
          <PackageCardHeader
            eyebrow="GLYPH SPECIMEN"
            title="Custom icon set"
            pillText={spec.pill}
            pillColor={spec.color}
          />
          <view class="pkg-icon-stage">
            <view class="pkg-icon-ring" style={{ borderColor: spec.color }}>
              {h(Icon, {
                testID: 'glyph',
                name: spec.name,
                color: spec.color,
                size: spec.size,
              })}
            </view>
          </view>
          {renderGlyphMeta(spec)}
          <ActionButton
            color={spec.color}
            title="Switch icon"
            testID="swap-icon"
            onPress={onSwap}
          />
        </>
      ),
    });
  };
});
