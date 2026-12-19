# Sign in with Apple (build 41): the app's entitlements file, given to the App target (run in ios/App)
require 'xcodeproj'
require 'fileutils'
FileUtils.cp('../../native/App.entitlements', 'App/App.entitlements')
proj = Xcodeproj::Project.open('App.xcodeproj')
app = proj.targets.find { |t| t.name == 'App' }
app.build_configurations.each { |c| c.build_settings['CODE_SIGN_ENTITLEMENTS'] = 'App/App.entitlements' }
proj.save
puts 'entitlements: App/App.entitlements'
