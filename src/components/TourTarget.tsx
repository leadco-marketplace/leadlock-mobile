import React, { useCallback } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { registerTourTarget } from '@/lib/tour';

export function TourTarget({
  id,
  children,
  style,
}: {
  id: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const setRef = useCallback((node: View | null) => {
    registerTourTarget(id, node);
  }, [id]);

  return (
    <View ref={setRef} collapsable={false} style={style}>
      {children}
    </View>
  );
}
