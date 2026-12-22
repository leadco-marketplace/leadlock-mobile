import React, { useState } from 'react';
import { LiveFeedScreen } from '@/screens/buyer/LiveFeedScreen';
import { MyLeadsScreen } from '@/screens/buyer/MyLeadsScreen';
import { RoleEnableCard } from '@/components/RoleEnableCard';
import { ScreenShell } from '@/components/ScreenShell';
import { GuestLockedScreen } from '@/screens/shared/GuestLockedScreen';
import { useAuth } from '@/contexts/AuthContext';

export function BuyHomeScreen() {
  const { profile, isGuest } = useAuth();
  const canBuy = isGuest || !!profile?.can_buy || profile?.role === 'buyer' || profile?.role === 'admin';
  const [tab, setTab] = useState<'feed' | 'mine'>('feed');

  if (!canBuy) {
    return (
      <ScreenShell title="Buy" subtitle="Unlock local jobs in your trades" scrollable>
        <RoleEnableCard missing="buyer" />
      </ScreenShell>
    );
  }

  if (tab === 'mine') {
    return isGuest
      ? <GuestLockedScreen tab="myleads" />
      : <MyLeadsScreen buyTab={tab} onBuyTab={setTab} />;
  }
  return <LiveFeedScreen buyTab={tab} onBuyTab={setTab} />;
}
