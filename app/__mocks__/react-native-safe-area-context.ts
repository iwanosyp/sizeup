// The phone's edges, stood in for the screen tests: the library's own mock (no insets).
module.exports = jest.requireActual('react-native-safe-area-context/jest/mock').default ?? jest.requireActual('react-native-safe-area-context/jest/mock');
