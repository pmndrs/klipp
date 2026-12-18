import { describe, expect, it } from 'vitest';

import * as spline from '../../../src/core/spline';
import * as targetPose from '../../../src/core/targetPose';
import { SplineDollyLookAtTargetsAim } from '../../../src/core/aim/SplineDollyLookAtTargetsAim';
import { HardLockToTargetBody } from '../../../src/core/body/HardLockToTargetBody';
import { SplineDollyBody } from '../../../src/core/body/SplineDollyBody';
import { SplineRollExtension } from '../../../src/core/extension/SplineRollExtension';
import { Klipp } from '../../../src/core/Klipp';
import { VirtualCamera, type BodyPiece } from '../../../src/core/VirtualCamera';

import { forwardDot } from '../mathHelpers';

const line = spline.create([
  [0, 0, 0],
  [10, 0, 0],
]);

function setup() {
  const klipp = new Klipp();
  const camera = new VirtualCamera('dolly');
  klipp.add(camera);
  return { klipp, camera };
}

describe('SplineDollyLookAtTargetsAim', () => {
  it("follows the camera's SplineDollyBody without being told about it", () => {
    const { klipp, camera } = setup();
    camera.setAim(
      new SplineDollyLookAtTargetsAim({
        targets: [
          { position: 0, lookAt: [0, 0, 5] },
          { position: 1, lookAt: [10, 0, 5] },
        ],
      }),
    );
    camera.setBody(new SplineDollyBody({ spline: line, position: 0.5 }));
    klipp.update(1 / 60);
    expect(forwardDot(camera.state.quaternion, camera.state.position, [5, 0, 5])).toBeCloseTo(1, 6);

    camera.setBody(new SplineDollyBody({ spline: line, position: 0.2 }));
    klipp.update(1 / 60);
    expect(camera.state.position[0]).toBeCloseTo(2, 6);
    expect(forwardDot(camera.state.quaternion, camera.state.position, [0, 0, 5])).toBeGreaterThan(
      forwardDot(camera.state.quaternion, camera.state.position, [10, 0, 5]),
    );
  });

  it('waits for the dolly to supply a distance before aiming or banking', () => {
    const { klipp, camera } = setup();
    const dolly = new SplineDollyBody({ spline: line, automaticDolly: { method: 'nearestPointToTarget' } });
    const aim = new SplineDollyLookAtTargetsAim();
    camera.setBody(dolly);
    camera.setAim(aim);
    camera.addExtension(new SplineRollExtension({ points: [{ position: 0, roll: 90 }] }));
    klipp.update(1 / 60);
    expect(aim.state.lookAt).toEqual([0, 0, 0]);
    expect(camera.state.referenceUp).toEqual([0, 1, 0]);

    dolly.target = targetPose.create();
    klipp.update(1 / 60);
    expect(aim.state.lookAt[0]).toBeCloseTo(1);
    expect(camera.state.referenceUp[2]).toBeCloseTo(1, 9);

    dolly.enabled = false;
    aim.activate();
    klipp.update(1 / 60);
    expect(aim.state.lookAt).toEqual([0, 0, 0]);
    expect(camera.state.referenceUp).toEqual([0, 1, 0]);
  });

  it('leaves the rotation alone under any other Body', () => {
    const { klipp, camera } = setup();
    camera.setBody(new HardLockToTargetBody(targetPose.create()));
    camera.setAim(new SplineDollyLookAtTargetsAim());
    klipp.update(1 / 60);
    expect(camera.state.quaternion).toEqual([0, 0, 0, 1]);
  });

  it('follows any Body with a path, its units and the distance along it', () => {
    const { klipp, camera } = setup();
    camera.setBody({
      spline: line,
      positionUnits: 'normalized',
      state: { distance: 2 },
      update: (out) => void out.position.splice(0, 3, 2, 0, 0),
    } as BodyPiece);
    camera.setAim(new SplineDollyLookAtTargetsAim());
    klipp.update(1 / 60);
    expect(forwardDot(camera.state.quaternion, camera.state.position, [10, 0, 0])).toBeCloseTo(1, 6);
  });
});
