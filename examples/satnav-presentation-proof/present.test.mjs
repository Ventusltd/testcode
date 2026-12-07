import {test} from 'node:test';
import assert from 'node:assert/strict';
import {present} from './present.mjs';
const cases=[
  [
    [
      {
        "kind": "straight",
        "remainingM": 300
      },
      {
        "kind": "left",
        "remainingM": 200
      },
      {
        "kind": "right",
        "remainingM": 100
      },
      {
        "kind": "end",
        "remainingM": 0
      }
    ],
    0,
    true,
    "Continue straight",
    300,
    true
  ],
  [
    [
      {
        "kind": "straight",
        "remainingM": 300
      },
      {
        "kind": "left",
        "remainingM": 200
      },
      {
        "kind": "right",
        "remainingM": 100
      },
      {
        "kind": "end",
        "remainingM": 0
      }
    ],
    1,
    true,
    "Turn left",
    200,
    true
  ],
  [
    [
      {
        "kind": "straight",
        "remainingM": 300
      },
      {
        "kind": "left",
        "remainingM": 200
      },
      {
        "kind": "right",
        "remainingM": 100
      },
      {
        "kind": "end",
        "remainingM": 0
      }
    ],
    2,
    true,
    "Turn right",
    100,
    true
  ],
  [
    [
      {
        "kind": "straight",
        "remainingM": 300
      },
      {
        "kind": "left",
        "remainingM": 200
      },
      {
        "kind": "right",
        "remainingM": 100
      },
      {
        "kind": "end",
        "remainingM": 0
      }
    ],
    3,
    true,
    "Destination ahead",
    0,
    true
  ],
  [
    [
      {
        "kind": "straight",
        "remainingM": 300
      },
      {
        "kind": "left",
        "remainingM": 200
      },
      {
        "kind": "right",
        "remainingM": 100
      },
      {
        "kind": "end",
        "remainingM": 0
      }
    ],
    0,
    false,
    "Route unavailable",
    null,
    false
  ],
  [
    null,
    0,
    true,
    "Route unavailable",
    null,
    false
  ],
  [
    [
      {
        "kind": "straight",
        "remainingM": 300
      },
      {
        "kind": "left",
        "remainingM": 200
      },
      {
        "kind": "right",
        "remainingM": 100
      },
      {
        "kind": "end",
        "remainingM": 0
      }
    ],
    -1,
    true,
    "Route unavailable",
    null,
    false
  ],
  [
    [
      {
        "kind": "straight",
        "remainingM": 300
      },
      {
        "kind": "left",
        "remainingM": 200
      },
      {
        "kind": "right",
        "remainingM": 100
      },
      {
        "kind": "end",
        "remainingM": 0
      }
    ],
    4,
    true,
    "Route unavailable",
    null,
    false
  ],
  [
    [
      {
        "kind": "straight",
        "remainingM": 300
      },
      {
        "kind": "left",
        "remainingM": 200
      },
      {
        "kind": "right",
        "remainingM": 201
      },
      {
        "kind": "end",
        "remainingM": 0
      }
    ],
    1,
    true,
    "Route unavailable",
    null,
    false
  ],
  [
    [
      {
        "kind": "unknown",
        "remainingM": 100
      },
      {
        "kind": "end",
        "remainingM": 0
      }
    ],
    0,
    true,
    "Route unavailable",
    null,
    false
  ],
  [
    [
      {
        "kind": "straight",
        "remainingM": 100
      },
      {
        "kind": "right",
        "remainingM": 0
      }
    ],
    0,
    true,
    "Route unavailable",
    null,
    false
  ],
  [
    [
      {
        "kind": "straight",
        "remainingM": 100
      },
      {
        "kind": "end",
        "remainingM": 1
      }
    ],
    0,
    true,
    "Route unavailable",
    null,
    false
  ],
  [
    [
      {
        "kind": "straight",
        "remainingM": 100
      },
      {
        "kind": "left",
        "remainingM": 100
      },
      {
        "kind": "end",
        "remainingM": 0
      }
    ],
    0,
    true,
    "Route unavailable",
    null,
    false
  ]
];
for (const [n,[plan,step,tracking,instruction,remainingM,routeVisible]] of cases.entries()) test('presentation case '+n,()=>{const got=present(plan,step,tracking);assert.equal(got.instruction,instruction);assert.equal(got.remainingM,remainingM);assert.equal(got.routeVisible,routeVisible);});
