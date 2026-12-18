import { drawData } from '../../scratch/generated/pager-view/ported-component';
import { LINE_COLOR } from '../navigation-lines';

export const SLIDES = [
  {
    number: 1,
    tag: 'INITIAL',
    caption: 'Mounted at startup with lazy preload distance 0.',
    accent: LINE_COLOR.presentation,
  },
  {
    number: 2,
    tag: 'SWIPE',
    caption: 'Mounts on first visit and stays warm when swiping back.',
    accent: LINE_COLOR.structure,
  },
  {
    number: 3,
    tag: 'SKIPPED ON JUMP',
    caption: 'Never mounts when jumping directly from page 1 to 5.',
    accent: LINE_COLOR.styling,
  },
  {
    number: 4,
    tag: 'ON DEMAND',
    caption: 'Waits until a swipe or command actually lands here.',
    accent: LINE_COLOR.performance,
  },
  {
    number: 5,
    tag: 'FINAL',
    caption: 'Reached via setPageWithoutAnimation without mounting 2–4.',
    accent: LINE_COLOR.routing,
  },
];

type ISlide = (typeof SLIDES)[number];

function view(className: string, children: unknown, style?: object) {
  return drawData({
    type: 'view',
    props: { class: className, style },
    children,
  });
}
function text(className: string, children: string, color?: string) {
  return drawData({
    type: 'text',
    props: { class: className, style: color ? { color } : undefined },
    children,
  });
}

export function drawSlide(slide: ISlide, ref: (node: unknown) => void) {
  const tint = { backgroundColor: slide.accent };
  const top = view('pkg-pager-slide-top', [
    view('pkg-pager-num', text('pkg-pager-num-text', `0${slide.number}`), tint),
    view('pkg-pill', text('pkg-pill-text', slide.tag, slide.accent)),
  ]);
  const copy = view('pkg-card-header-copy', [
    text('pkg-pager-title', `Page ${slide.number} of ${SLIDES.length}`),
    text('pkg-pager-caption', slide.caption),
  ]);
  return drawData({
    type: 'view',
    props: { key: slide.number, collapsable: false },
    children: drawData({
      type: 'view',
      props: {
        class: 'pkg-pager-slide',
        testID: `pager-page-${slide.number}`,
        ref,
      },
      children: [
        view('pkg-pager-bar', [], tint),
        view('pkg-pager-slide-body', [top, copy]),
      ],
    }),
  });
}
