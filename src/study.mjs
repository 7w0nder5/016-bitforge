export const study = {
  "settings": {
    "bits": 10,
    "sigma": 1.2,
    "slope": 0.8,
    "offset": 0,
    "memory": 0,
    "trim": [
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0
    ]
  },
  "step": 0.5,
  "radius": 4,
  "first": 16001,
  "n": 4096,
  "limit": 0.75,
  "scenarios": [
    {
      "bow": 0,
      "summary": {
        "packed": {
          "before": {
            "pass": 0,
            "median": 2.053633193862993,
            "p95": 2.361268246362613,
            "max": 2.7321414557057437
          },
          "after": {
            "pass": 0,
            "median": 1.195519628148645,
            "p95": 1.589393471491121,
            "max": 2.1446057554460367
          },
          "boundary": 3964,
          "trim": {
            "both": 0,
            "neither": 4096,
            "onlyA": 0,
            "onlyB": 0
          }
        },
        "mirror": {
          "before": {
            "pass": 3864,
            "median": 0.36981156583658503,
            "p95": 0.7665860407625473,
            "max": 1.5602403250794055
          },
          "after": {
            "pass": 4096,
            "median": 0.23660255941598507,
            "p95": 0.38028652664218043,
            "max": 0.66883125531254
          },
          "boundary": 5,
          "trim": {
            "both": 3864,
            "neither": 0,
            "onlyA": 0,
            "onlyB": 232
          }
        },
        "woven": {
          "before": {
            "pass": 3896,
            "median": 0.3675774574089701,
            "p95": 0.7454300700108263,
            "max": 1.4998728894348687
          },
          "after": {
            "pass": 4095,
            "median": 0.23424876375111126,
            "p95": 0.3751635930543671,
            "max": 0.8106277408975302
          },
          "boundary": 5,
          "trim": {
            "both": 3896,
            "neither": 1,
            "onlyA": 0,
            "onlyB": 199
          }
        }
      },
      "mirrorVsWoven": {
        "both": 3681,
        "neither": 17,
        "onlyA": 183,
        "onlyB": 215
      },
      "trimmedMirrorVsWoven": {
        "both": 4095,
        "neither": 0,
        "onlyA": 1,
        "onlyB": 0
      }
    },
    {
      "bow": 0.6,
      "summary": {
        "packed": {
          "before": {
            "pass": 0,
            "median": 2.0695632887656075,
            "p95": 2.3652305518244248,
            "max": 2.7255805622727394
          },
          "after": {
            "pass": 0,
            "median": 1.5554586843362017,
            "p95": 1.9705983516307128,
            "max": 2.441018377557441
          },
          "boundary": 4096,
          "trim": {
            "both": 0,
            "neither": 4096,
            "onlyA": 0,
            "onlyB": 0
          }
        },
        "mirror": {
          "before": {
            "pass": 83,
            "median": 1.5590344843117236,
            "p95": 2.1704611259517037,
            "max": 3.098196303019961
          },
          "after": {
            "pass": 4092,
            "median": 0.24914433072751763,
            "p95": 0.45598999381195426,
            "max": 0.9223237767020009
          },
          "boundary": 1984,
          "trim": {
            "both": 83,
            "neither": 4,
            "onlyA": 0,
            "onlyB": 4009
          }
        },
        "woven": {
          "before": {
            "pass": 3894,
            "median": 0.3868027057552581,
            "p95": 0.7471532099448268,
            "max": 1.5015143039472036
          },
          "after": {
            "pass": 4095,
            "median": 0.27012072616054184,
            "p95": 0.41195830122478583,
            "max": 0.8450222438551691
          },
          "boundary": 4,
          "trim": {
            "both": 3894,
            "neither": 1,
            "onlyA": 0,
            "onlyB": 201
          }
        }
      },
      "mirrorVsWoven": {
        "both": 76,
        "neither": 195,
        "onlyA": 7,
        "onlyB": 3818
      },
      "trimmedMirrorVsWoven": {
        "both": 4091,
        "neither": 0,
        "onlyA": 1,
        "onlyB": 4
      }
    }
  ]
}
