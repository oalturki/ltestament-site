# Adds the prayer-times widget (app/native/widget) to the Xcode project that «npx cap add ios» generates on each build:
# a widget-extension target, its sources, and its embedding in the app. Run from app/ios/App: ruby ../../native/add_widget.rb
require 'xcodeproj'
proj = Xcodeproj::Project.open('App.xcodeproj')
app = proj.targets.find { |t| t.name == 'App' }
team = ENV['TEAM'] || 'V7R4HC66Y3'
src = File.expand_path('../../native/widget', Dir.pwd)
dst = File.join(Dir.pwd, 'PrayerWidget')
FileUtils.rm_rf(dst); FileUtils.cp_r(src, dst)

w = proj.new_target(:app_extension, 'PrayerWidget', :ios, '17.0', nil, :swift)
grp = proj.main_group.new_group('PrayerWidget', 'PrayerWidget')
Dir[File.join(dst, '**', '*.swift')].sort.each do |f|
  ref = grp.new_reference(f.sub(dst + '/', ''))
  w.add_file_references([ref])
end
grp.new_reference('Info.plist')
w.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.ltestament.app.widget'
  s['INFOPLIST_FILE'] = 'PrayerWidget/Info.plist'
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['PRODUCT_NAME'] = '$(TARGET_NAME)'
  s['SWIFT_VERSION'] = '5.0'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '17.0'
  s['TARGETED_DEVICE_FAMILY'] = '1,2'
  s['SKIP_INSTALL'] = 'YES'
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['DEVELOPMENT_TEAM'] = team
  s['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
  s['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  s['SWIFT_EMIT_LOC_STRINGS'] = 'YES'
end
app.add_dependency(w)
embed = app.copy_files_build_phases.find { |p| p.symbol_dst_subfolder_spec == :plug_ins } ||
        app.new_copy_files_build_phase('Embed Foundation Extensions').tap { |p| p.symbol_dst_subfolder_spec = :plug_ins }
bf = embed.add_file_reference(w.product_reference)
bf.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
proj.save
puts 'widget target added'
