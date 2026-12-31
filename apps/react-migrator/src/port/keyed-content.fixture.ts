export const KEYED_PAGES = `
  import { Component } from 'react';
  import { View } from 'react-native';
  export class Pages extends Component<{ isReversed: boolean }> {
    componentDidUpdate() {}
    render() {
      const first = <View key="first" testID="first" />;
      const second = <View key="second" testID="second" />;
      return <View testID="pages">{this.props.isReversed ? [second, first] : [first, second]}</View>;
    }
  }
`;
