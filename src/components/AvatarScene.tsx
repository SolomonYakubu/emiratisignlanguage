'use client';

import React, { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Environment, ContactShadows, Html } from '@react-three/drei';
import AvatarModel, { AvatarModelHandle, OutfitId } from './AvatarModel';

interface AvatarSceneProps {
  avatarUrl: string;
  outfit: OutfitId;
}

const AvatarScene = React.forwardRef<AvatarModelHandle, AvatarSceneProps>(function AvatarScene(
  { avatarUrl, outfit },
  ref,
) {
  return (
    <Canvas camera={{ position: [0, 1.2, 4.8], fov: 40 }} shadows dpr={[1, 2]}>
      <color attach="background" args={['#0d1117']} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 5, 4]} intensity={1.2} castShadow />
      <directionalLight position={[-3, 2, -4]} intensity={0.3} />

      <Suspense
        fallback={
          <Html center>
            <div className="text-sm text-neutral-300">loading avatar…</div>
          </Html>
        }
      >
        <group position={[0, -1, 0]}>
          <AvatarModel ref={ref} url={avatarUrl} outfit={outfit} />
        </group>
        <Environment preset="city" />
        <ContactShadows position={[0, -1, 0]} opacity={0.5} scale={6} blur={2.5} far={2} />
      </Suspense>

      <OrbitControls
        enablePan={false}
        minDistance={1.4}
        maxDistance={5}
        target={[0, 0.8, 0]}
        maxPolarAngle={Math.PI / 1.8}
      />
    </Canvas>
  );
});

export default AvatarScene;
