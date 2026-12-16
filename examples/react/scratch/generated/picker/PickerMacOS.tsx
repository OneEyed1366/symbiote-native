import * as React from 'react';
import UnimplementedView from './UnimplementedView';
class PickerMacOS extends React.Component<{}> {
  static Item: typeof UnimplementedView = UnimplementedView;
  render(): React.ReactNode {
    return <UnimplementedView />;
  }
}
export default PickerMacOS;
