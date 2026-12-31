import * as React from 'react';
import UnimplementedView from './UnimplementedView';
class PickerMacOS extends React.Component<object> {
  static Item: typeof UnimplementedView = UnimplementedView;
  override render(): React.ReactNode {
    return <UnimplementedView />;
  }
}
export default PickerMacOS;
