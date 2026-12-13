import * as inputAxis from '../../core/input/axis';
import type { InputAxisData, InputAxisParams, InputAxisSettings } from '../../core/input/axis';
import { withDefaults } from '../../core/params';

import { assignChanged } from '../assignChanged';

/** Sets the settings of `axis`, over `defaults`, that changed since the last render. Its value stays as it is. */
export function assignAxisSettings(
  axis: InputAxisData,
  defaults: InputAxisSettings,
  settings: InputAxisSettings | undefined,
): void {
  const { recentering, autoMove, ...rest } = settings ?? {};
  const params = withDefaults<InputAxisParams>(inputAxis.createParams(defaults), rest);
  assignChanged(axis.recentering, withDefaults(params.recentering, recentering));
  assignChanged(axis.autoMove, withDefaults(params.autoMove, autoMove));
  const { value: _value, recentering: _recentering, autoMove: _autoMove, ...fields } = params;
  assignChanged(axis, fields);
}
