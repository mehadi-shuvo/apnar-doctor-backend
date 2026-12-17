import { HH_MM_TIME_REGEX } from './time.constants';

describe('HH_MM_TIME_REGEX', () => {
  it.each(['00:00', '09:30', '23:59'])(
    'accepts valid HH:mm value %s',
    (value) => {
      expect(HH_MM_TIME_REGEX.test(value)).toBe(true);
    },
  );

  it.each(['24:00', '9:30', '12:60', '12:00:00'])(
    'rejects invalid HH:mm value %s',
    (value) => {
      expect(HH_MM_TIME_REGEX.test(value)).toBe(false);
    },
  );
});
