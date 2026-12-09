import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

interface VideoPlayerBoxProps {
  url: string;
  style?: StyleProp<ViewStyle>;
  autoPlay?: boolean;
}

export function VideoPlayerBox({
  url,
  style,
  autoPlay = false,
}: VideoPlayerBoxProps) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = false;
    if (autoPlay) {
      p.play();
    }
  });

  return (
    <View style={[styles.wrap, style]}>
      <VideoView
        style={styles.video}
        player={player}
        nativeControls
        contentFit="contain"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    height: '100%',
    backgroundColor: '#111827',
    overflow: 'hidden',
  },
  video: {
    width: '100%',
    height: '100%',
  },
});