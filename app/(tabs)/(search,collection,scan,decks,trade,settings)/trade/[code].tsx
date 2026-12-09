/**
 * arenabox://trade/123456 (the link in a trade's QR code): scanned with the phone's own camera
 * app, it opens ArenaBox and joins that trade. The Trade tab then opens it once both are in.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { joinTrade, readCode } from '../../../../src/trade/room';

export default function TradeLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  useEffect(() => {
    const c = readCode(`/trade/${code ?? ''}`);
    if (c) joinTrade(c);
    router.replace('/trade');
  }, [code]);
  return null;
}
