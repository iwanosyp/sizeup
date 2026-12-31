Pod::Spec.new do |s|
  s.name = 'SizeupCrash'
  s.version = '0.1.0'
  s.summary = 'Notes a crash for Sizeup\'s own report'
  s.homepage = 'https://sizeup.au'
  s.license = { :type => 'UNLICENSED' }
  s.author = 'Sizeup'
  s.platforms = { :ios => '16.4' }
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'MetricKit'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
