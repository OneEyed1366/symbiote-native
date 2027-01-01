export const solidTarget = {
  adapterModule: '@symbiote-native/solid',
  typeTwins: {
    GestureResponderHandlers: 'IResponderProps',
    LayoutChangeEvent: 'ISymbioteEvent',
    ImageStyle: 'IViewStyle',
  },
  hookTwins: {
    useColorScheme: { name: 'createColorScheme' },
    useWindowDimensions: { name: 'createWindowDimensions' },
  },
};
