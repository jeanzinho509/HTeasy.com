import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';

interface HTEasyLogoProps {
  size?: number;
  variant?: 'onBlue' | 'onYellow';
}

export function HTEasyLogo({
  size = 26,
  variant = 'onBlue',
}: HTEasyLogoProps) {
  const pinColor = variant === 'onBlue' ? '#FFC815' : '#0051c3';
  const innerCircleColor = variant === 'onBlue' ? '#0051c3' : '#FFC815';
  const letterColor = variant === 'onBlue' ? '#FFC815' : '#0051c3';

  return (
    <Svg width={size} height={size * 1.2} viewBox="0 0 64 78">
      <Path
        d="M32 2C15.43 2 2 15.43 2 32c0 20.5 25.4 42.1 28.1 44.3a3 3 0 0 0 3.8 0C36.6 74.1 62 52.5 62 32 62 15.43 48.57 2 32 2z"
        fill={pinColor}
      />
      <Circle cx="32" cy="30" r="16" fill={innerCircleColor} />
      <SvgText
        x="32"
        y="37"
        textAnchor="middle"
        fontSize="21"
        fontWeight="900"
        fill={letterColor}
      >
        H
      </SvgText>
    </Svg>
  );
}