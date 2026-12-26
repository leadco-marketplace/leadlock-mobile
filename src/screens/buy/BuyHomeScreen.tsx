import React, { useEffect, useState } from 'react';
import { onBuySegment } from '@/lib/tour';
import { consumePendingMyLeadsSegment } from '@/lib/callReminder';
import { LiveFeedScreen } from '@/screens/buyer/LiveFeedScreen';
import { MyLeadsScreen } from '@/screens/buyer/MyLeadsScreen';
import { RoleEnableCard } from '@/components/RoleEnableCard';
import { ScreenShell } from '@/components/ScreenShell';
import { GuestLockedScreen } from '@/screens/shared/GuestLockedScreen';
import { BuyNavPills, type BuySegment } from '@/components/BuyNavPills';
import { useAuth } from '@/contexts/AuthContext';

export function BuyHomeScreen() {
  const { profile, isGuest } = useAuth();
  const canBuy = isGuest || !!profile?.can_buy || profile?.role === 'buyer' || profile?.role === 'admin';
  const [segment, setSegment] = useState<BuySegment>(isGuest ? 'all' : 'matches');

  useEffect(() => onBuySegment((next) => {
    setSegment(next);
    if (next === 'mine') consumePendingMyLeadsSegment();
  }), []);
  useEffect(() => {
    if (consumePendingMyLeadsSegment()) setSegment('mine');
  }, []);

  if (!canBuy) {
    return (
      <ScreenShell title="Buy" subtitle="Unlock local jobs in your trades" scrollable>
        <RoleEnableCard missing="buyer" />
      </ScreenShell>
    );
  }

  if (segment === 'mine') {
    if (isGuest) {
      return (
        <GuestLockedScreen
          tab="myleads"
          headerExtra={<BuyNavPills segment={segment} onSegment={setSegment} />}
        />
      );
    }
    return <MyLeadsScreen segment={segment} onSegment={setSegment} />;
  }

  return (
    <LiveFeedScreen
      segment={segment}
      onSegment={setSegment}
    />
  );
}
